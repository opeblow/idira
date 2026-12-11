// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {StdInvariant} from "forge-std/StdInvariant.sol";
import {PayeeRegistry} from "../src/PayeeRegistry.sol";
import {WotsVerifier} from "../src/WotsVerifier.sol";
import {AgentPolicy} from "../src/AgentPolicy.sol";
import {ErrandVault} from "../src/ErrandVault.sol";
import {MockTUSD8} from "./mocks/MockTUSD8.sol";
import {WotsTestHelper} from "./helpers/WotsTestHelper.sol";

contract ErrandVaultHandler is Test {
    MockTUSD8 public tusd8;
    PayeeRegistry public registry;
    ErrandVault public vault;

    uint256[] internal senderPks;
    address[] internal senders;
    address[] internal guardians;
    address[] internal registeredPayees;
    address public attestor;

    struct GhostErrand {
        uint256 id;
        address sender;
        address guardian;
        uint128 perClaimCap;
        uint128 guardianThreshold;
        WotsTestHelper.Keypair kp;
        uint256 reclaimCount;
        bool closed;
    }

    uint256 public totalFunded;
    uint256 public totalPaidToPayees;
    uint256 public totalReturnedToSenders;
    uint256 public nonceCounter;

    GhostErrand[] public ghostErrands;
    mapping(uint256 => uint256) public errandIdx;
    mapping(uint256 => bool) public guardianApproved;
    uint256[] public settledClaimIds;
    uint256[] public pendingClaimIds;

    constructor(
        MockTUSD8 _tusd8,
        PayeeRegistry _registry,
        ErrandVault _vault,
        address _attestor
    ) {
        tusd8 = _tusd8;
        registry = _registry;
        vault = _vault;
        attestor = _attestor;

        for (uint256 i = 1; i <= 3; ++i) {
            uint256 pk = 0x1000 + i;
            address s = vm.addr(pk);
            senderPks.push(pk);
            senders.push(s);
            tusd8.mint(s, 1_000_000_000);
            guardians.push(makeAddr(string.concat("guardian-", vm.toString(i))));
        }

        vm.startPrank(attestor);
        for (uint256 i = 1; i <= 3; ++i) {
            address p = makeAddr(string.concat("payee-", vm.toString(i)));
            registry.registerPayee(p, 1, keccak256(abi.encodePacked("ATT-", i)), string.concat("School ", vm.toString(i)));
            registeredPayees.push(p);
        }
        vm.stopPrank();
    }

    struct CreateLocals {
        address s;
        uint256 pk;
        address g;
        uint128 amount;
        uint128 cap;
        uint128 threshold;
        uint64 expiry;
        bytes32 nonce;
    }

    function createErrand(uint256 senderSeed, uint128 amountSeed, uint128 capSeed, uint128 threshSeed, uint32 ttl) external {
        CreateLocals memory loc;
        {
            uint256 sIdx = senderSeed % senders.length;
            loc.s = senders[sIdx];
            loc.pk = senderPks[sIdx];
            loc.g = guardians[sIdx];
        }

        loc.amount = uint128(bound(amountSeed, 100, 10_000_000));
        if (tusd8.balanceOf(loc.s) < loc.amount) return;
        loc.cap = uint128(bound(capSeed, 1, loc.amount));
        loc.threshold = uint128(bound(threshSeed, 0, loc.cap));
        loc.expiry = uint64(block.timestamp + bound(ttl, 60, 30 days));
        WotsTestHelper.Keypair memory kp;
        {
            bytes32 sealSalt = keccak256(abi.encodePacked("inv-seal-salt", ++nonceCounter));
            bytes32 pubSeed = keccak256(abi.encodePacked(loc.s, sealSalt, block.chainid, address(vault)));
            kp = WotsTestHelper.deriveKeypair(keccak256(abi.encodePacked("ms", nonceCounter)), pubSeed);
        }

        ErrandVault.ErrandParams memory p;
        {
            address[] memory payees = new address[](2);
            payees[0] = registeredPayees[0];
            payees[1] = registeredPayees[1];

            vm.startPrank(attestor);
            for (uint256 i = 0; i < 2; ++i) {
                if (!registry.isActivePayee(payees[i], 1)) {
                    registry.reactivatePayee(payees[i]);
                }
            }
            vm.stopPrank();

            p = ErrandVault.ErrandParams({
                sender: loc.s,
                guardian: loc.g,
                purpose: keccak256("SCHOOL_FEES"),
                payeeCategory: 1,
                payees: payees,
                amount: loc.amount,
                perClaimCap: loc.cap,
                guardianThreshold: loc.threshold,
                expiry: loc.expiry,
                sealCommit: kp.sealCommit,
                copOverride: bytes32(0)
            });
        }

        loc.nonce = vault.errandAuthNonce(p);

        ErrandVault.Auth3009 memory a;
        {
            bytes32 structHash = keccak256(
                abi.encode(
                    tusd8.RECEIVE_WITH_AUTHORIZATION_TYPEHASH(),
                    loc.s,
                    address(vault),
                    uint256(loc.amount),
                    uint256(0),
                    block.timestamp + 1 hours,
                    loc.nonce
                )
            );
            bytes32 digest = keccak256(abi.encodePacked("\x19\x01", tusd8.DOMAIN_SEPARATOR(), structHash));
            (uint8 v, bytes32 r, bytes32 sigS) = vm.sign(loc.pk, digest);
            a = ErrandVault.Auth3009({
                from: loc.s,
                to: address(vault),
                value: loc.amount,
                validAfter: 0,
                validBefore: block.timestamp + 1 hours,
                nonce: loc.nonce,
                v: v,
                r: r,
                s: sigS
            });
        }

        uint256 id = vault.createWithAuthorization(p, a);
        totalFunded += loc.amount;

        errandIdx[id] = ghostErrands.length;
        ghostErrands.push(
            GhostErrand({
                id: id,
                sender: loc.s,
                guardian: loc.g,
                perClaimCap: loc.cap,
                guardianThreshold: loc.threshold,
                kp: kp,
                reclaimCount: 0,
                closed: false
            })
        );
    }

    function submitClaim(uint256 errandSeed, uint256 payeeSeed, uint128 amtSeed) external {
        if (ghostErrands.length == 0) return;
        GhostErrand storage ge = ghostErrands[errandSeed % ghostErrands.length];
        ErrandVault.Errand memory e = vault.getErrand(ge.id);
        if (e.closed || e.balance == 0 || block.timestamp >= e.expiry) return;

        address p = registeredPayees[payeeSeed % 2];
        if (!registry.isActivePayee(p, 1)) return;

        uint128 maxAmt = e.balance < e.perClaimCap ? e.balance : e.perClaimCap;
        uint128 amt = uint128(bound(amtSeed, 1, maxAmt));

        vm.prank(p);
        uint256 claimId = vault.claim(ge.id, amt, keccak256(abi.encodePacked("INV", nonceCounter++)));
        if (amt <= e.guardianThreshold) {
            totalPaidToPayees += amt;
            settledClaimIds.push(claimId);
        } else {
            pendingClaimIds.push(claimId);
        }
    }

    function approveClaim(uint256 claimSeed) external {
        if (pendingClaimIds.length == 0) return;
        uint256 claimId = pendingClaimIds[claimSeed % pendingClaimIds.length];
        ErrandVault.Claim memory c = vault.getClaim(claimId);
        if (c.status != ErrandVault.ClaimStatus.Pending) return;
        ErrandVault.Errand memory e = vault.getErrand(c.errandId);
        if (e.closed || block.timestamp >= e.expiry) return;
        if (!registry.isActivePayee(c.payee, e.payeeCategory)) return;

        guardianApproved[claimId] = true;
        vm.prank(e.guardian);
        vault.approve(claimId);

        totalPaidToPayees += c.amount;
        settledClaimIds.push(claimId);
    }

    function rejectClaim(uint256 claimSeed) external {
        if (pendingClaimIds.length == 0) return;
        uint256 claimId = pendingClaimIds[claimSeed % pendingClaimIds.length];
        ErrandVault.Claim memory c = vault.getClaim(claimId);
        if (c.status != ErrandVault.ClaimStatus.Pending) return;
        ErrandVault.Errand memory e = vault.getErrand(c.errandId);
        if (e.closed) return;

        vm.prank(e.guardian);
        vault.reject(claimId, keccak256("REJECTED"));
    }

    function sweepErrand(uint256 errandSeed, uint32 warpSec) external {
        if (ghostErrands.length == 0) return;
        GhostErrand storage ge = ghostErrands[errandSeed % ghostErrands.length];
        ErrandVault.Errand memory e = vault.getErrand(ge.id);
        if (e.closed) return;

        if (block.timestamp < e.expiry) {
            vm.warp(e.expiry + bound(warpSec, 0, 1 days));
        }

        uint256 refund = uint256(e.balance) + uint256(e.pendingAmount);
        vault.sweep(ge.id);
        totalReturnedToSenders += refund;
        ge.closed = true;
    }

    function reclaimErrand(uint256 errandSeed) external {
        if (ghostErrands.length == 0) return;
        GhostErrand storage ge = ghostErrands[errandSeed % ghostErrands.length];
        ErrandVault.Errand memory e = vault.getErrand(ge.id);
        if (e.closed || e.sealSpent) return;

        bytes32 digest = vault.reclaimDigest(ge.id);
        bytes memory proof = WotsTestHelper.sign(ge.kp, digest);

        uint256 refund = uint256(e.balance) + uint256(e.pendingAmount);
        vm.prank(ge.sender);
        vault.reclaimSealed(ge.id, proof);

        totalReturnedToSenders += refund;
        ge.reclaimCount += 1;
        ge.closed = true;
    }

    function togglePayee(uint256 payeeSeed) external {
        address p = registeredPayees[payeeSeed % 2];
        vm.startPrank(attestor);
        if (registry.isActivePayee(p, 1)) {
            registry.suspendPayee(p, keccak256("ROUTINE_REVIEW"));
        } else {
            registry.reactivatePayee(p);
        }
        vm.stopPrank();
    }

    function ghostErrandsLength() external view returns (uint256) {
        return ghostErrands.length;
    }

    function settledClaimsLength() external view returns (uint256) {
        return settledClaimIds.length;
    }

    function isKnownPayee(address a) external view returns (bool) {
        for (uint256 i = 0; i < registeredPayees.length; ++i) {
            if (registeredPayees[i] == a) return true;
        }
        return false;
    }
}

contract ErrandVaultInvariantTest is StdInvariant, Test {
    MockTUSD8 public tusd8;
    PayeeRegistry public registry;
    WotsVerifier public wots;
    AgentPolicy public agentPolicy;
    ErrandVault public vault;
    ErrandVaultHandler public handler;

    address internal attestor = makeAddr("inv-attestor");

    function setUp() public {
        tusd8 = new MockTUSD8();
        registry = new PayeeRegistry(attestor);
        wots = new WotsVerifier();
        agentPolicy = new AgentPolicy();
        vault = new ErrandVault(address(tusd8), address(registry), address(wots), address(agentPolicy));
        handler = new ErrandVaultHandler(tusd8, registry, vault, attestor);

        targetContract(address(handler));
    }

    // I-1: Conservation — vault tUSD8 balance equals open Errand balances + pending claims
    function invariant_I1_Conservation() public view {
        uint256 len = handler.ghostErrandsLength();
        uint256 sumOpen = 0;
        uint256 sumPending = 0;
        for (uint256 i = 0; i < len; ++i) {
            (uint256 id, , , , , , , ) = handler.ghostErrands(i);
            ErrandVault.Errand memory e = vault.getErrand(id);
            sumOpen += e.balance;
            sumPending += e.pendingAmount;
        }
        assertEq(sumOpen, vault.totalOpenBalances());
        assertEq(sumPending, vault.totalPendingClaims());
        assertEq(tusd8.balanceOf(address(vault)), sumOpen + sumPending);
        assertEq(
            handler.totalFunded(),
            tusd8.balanceOf(address(vault)) + handler.totalPaidToPayees() + handler.totalReturnedToSenders()
        );
    }

    // I-2: Purpose integrity — every settled claim goes to an allowlisted registered payee
    function invariant_I2_PurposeIntegrity() public view {
        uint256 len = handler.settledClaimsLength();
        for (uint256 i = 0; i < len; ++i) {
            uint256 claimId = handler.settledClaimIds(i);
            ErrandVault.Claim memory c = vault.getClaim(claimId);
            assertEq(uint8(c.status), uint8(ErrandVault.ClaimStatus.Settled));
            assertTrue(vault.isAllowlistedPayee(c.errandId, c.payee));
            assertTrue(handler.isKnownPayee(c.payee));
        }
    }

    // I-3: Caps hold — no settled claim exceeds perClaimCap or skips guardian above threshold
    function invariant_I3_CapsHold() public view {
        uint256 len = handler.settledClaimsLength();
        for (uint256 i = 0; i < len; ++i) {
            uint256 claimId = handler.settledClaimIds(i);
            ErrandVault.Claim memory c = vault.getClaim(claimId);
            ErrandVault.Errand memory e = vault.getErrand(c.errandId);
            assertLe(c.amount, e.perClaimCap);
            if (c.amount > e.guardianThreshold) {
                assertTrue(handler.guardianApproved(claimId));
            }
        }
    }

    // I-4: One-time seal — each sealCommit authorizes at most one reclaim and stays spent forever
    function invariant_I4_OneTimeSeal() public view {
        uint256 len = handler.ghostErrandsLength();
        for (uint256 i = 0; i < len; ++i) {
            (uint256 id, , , , , , uint256 reclaimCount, ) = handler.ghostErrands(i);
            ErrandVault.Errand memory e = vault.getErrand(id);
            assertLe(reclaimCount, 1);
            if (reclaimCount == 1) {
                assertTrue(e.sealSpent);
                assertTrue(e.closed);
                assertEq(e.balance, 0);
                assertEq(e.pendingAmount, 0);
            }
        }
    }
}
