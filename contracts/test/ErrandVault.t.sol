// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {PayeeRegistry} from "../src/PayeeRegistry.sol";
import {WotsVerifier} from "../src/WotsVerifier.sol";
import {AgentPolicy} from "../src/AgentPolicy.sol";
import {ErrandVault} from "../src/ErrandVault.sol";
import {MockTUSD8} from "./mocks/MockTUSD8.sol";
import {WotsTestHelper} from "./helpers/WotsTestHelper.sol";

contract ErrandVaultTest is Test {
    MockTUSD8 public tusd8;
    PayeeRegistry public registry;
    WotsVerifier public wots;
    AgentPolicy public agentPolicy;
    ErrandVault public vault;

    uint256 internal senderPk = 0xA11CE;
    address internal sender = vm.addr(senderPk);

    uint256 internal guardianPk = 0xB0B;
    address internal guardian = vm.addr(guardianPk);

    address internal attestor = makeAddr("attestor");
    address internal relayer = makeAddr("relayer");
    address internal school = makeAddr("greenfield_college");
    address internal pharmacy = makeAddr("ikorodu_pharmacy");
    address internal attacker = makeAddr("fake_bursar");
    address internal agentKey = makeAddr("errand_agent");

    bytes32 internal constant PURPOSE_SCHOOL = keccak256("SCHOOL_FEES");

    function setUp() public {
        tusd8 = new MockTUSD8();
        registry = new PayeeRegistry(attestor);
        wots = new WotsVerifier();
        agentPolicy = new AgentPolicy();
        vault = new ErrandVault(address(tusd8), address(registry), address(wots), address(agentPolicy));

        vm.startPrank(attestor);
        registry.registerPayee(school, 1, keccak256("CAC-GREENFIELD-001"), "Greenfield College Ltd");
        registry.registerPayee(pharmacy, 3, keccak256("PCN-IKORODU-009"), "Ikorodu Community Pharmacy");
        vm.stopPrank();

        tusd8.mint(sender, 100_000_000); // 100 tUSD8 (6 decimals)
    }

    function _signAuth3009(
        uint256 pk,
        address from,
        address to,
        uint256 value,
        uint256 validAfter,
        uint256 validBefore,
        bytes32 nonce
    ) internal view returns (ErrandVault.Auth3009 memory auth) {
        bytes32 structHash = keccak256(
            abi.encode(
                tusd8.RECEIVE_WITH_AUTHORIZATION_TYPEHASH(),
                from,
                to,
                value,
                validAfter,
                validBefore,
                nonce
            )
        );
        bytes32 digest = keccak256(abi.encodePacked("\x19\x01", tusd8.DOMAIN_SEPARATOR(), structHash));
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(pk, digest);
        auth = ErrandVault.Auth3009({
            from: from,
            to: to,
            value: value,
            validAfter: validAfter,
            validBefore: validBefore,
            nonce: nonce,
            v: v,
            r: r,
            s: s
        });
    }

    function _defaultParams(
        uint128 amount,
        uint128 cap,
        uint128 threshold,
        uint64 expiry,
        bytes32 copOverride,
        bytes32 masterSeed
    ) internal view returns (ErrandVault.ErrandParams memory params, WotsTestHelper.Keypair memory kp) {
        // The WOTS+ pubSeed comes from its own salt: the EIP-3009 nonce now commits to the
        // params (including sealCommit), so it cannot also feed the seal derivation.
        bytes32 sealSalt = keccak256(abi.encodePacked("seal-salt", masterSeed, amount));
        {
            bytes32 pubSeed = keccak256(abi.encodePacked(sender, sealSalt, block.chainid, address(vault)));
            kp = WotsTestHelper.deriveKeypair(masterSeed, pubSeed);
        }

        address[] memory payees = new address[](1);
        payees[0] = school;
        params = ErrandVault.ErrandParams({
            sender: sender,
            guardian: guardian,
            purpose: PURPOSE_SCHOOL,
            payeeCategory: 1,
            payees: payees,
            amount: amount,
            perClaimCap: cap,
            guardianThreshold: threshold,
            expiry: expiry,
            sealCommit: kp.sealCommit,
            copOverride: copOverride
        });
    }

    function _signParams(ErrandVault.ErrandParams memory params)
        internal
        view
        returns (ErrandVault.Auth3009 memory)
    {
        return _signAuth3009(
            senderPk,
            sender,
            address(vault),
            params.amount,
            0,
            block.timestamp + 1 days,
            vault.errandAuthNonce(params)
        );
    }

    function _createDefaultErrand(
        uint128 amount,
        uint128 cap,
        uint128 threshold,
        uint64 expiry,
        bytes32 copOverride,
        bytes32 masterSeed
    ) internal returns (uint256 id, WotsTestHelper.Keypair memory kp) {
        ErrandVault.ErrandParams memory params;
        (params, kp) = _defaultParams(amount, cap, threshold, expiry, copOverride, masterSeed);
        ErrandVault.Auth3009 memory auth = _signParams(params);

        vm.prank(relayer);
        id = vault.createWithAuthorization(params, auth);
    }

    // ERR-1 & COP-1
    function test_ERR1_CreateAndFundWithEIP3009() public {
        bytes32 overrideHash = keccak256("Typo in bill: Greenfeild -> Greenfield");
        (uint256 id, WotsTestHelper.Keypair memory kp) = _createDefaultErrand(
            4_200_000, // 4.20 tUSD8
            4_200_000,
            2_000_000, // 2.00 tUSD8 threshold
            uint64(block.timestamp + 30 days),
            overrideHash,
            keccak256("seed-1")
        );

        ErrandVault.Errand memory e = vault.getErrand(id);
        assertEq(e.sender, sender);
        assertEq(e.guardian, guardian);
        assertEq(e.balance, 4_200_000);
        assertEq(e.sealCommit, kp.sealCommit);
        assertEq(e.copOverride, overrideHash);
        assertEq(tusd8.balanceOf(address(vault)), 4_200_000);
        assertEq(vault.totalOpenBalances(), 4_200_000);
    }

    function test_ERR1_RevertOnAuthorizationSenderMismatch() public {
        bytes32 nonce = keccak256("mismatch");
        WotsTestHelper.Keypair memory kp = WotsTestHelper.deriveKeypair(keccak256("s"), keccak256("p"));
        address[] memory payees = new address[](1);
        payees[0] = school;

        ErrandVault.ErrandParams memory params = ErrandVault.ErrandParams({
            sender: attacker, // attacker tries to claim sender role on Adaeze's signature!
            guardian: guardian,
            purpose: PURPOSE_SCHOOL,
            payeeCategory: 1,
            payees: payees,
            amount: 1_000_000,
            perClaimCap: 1_000_000,
            guardianThreshold: 1_000_000,
            expiry: uint64(block.timestamp + 7 days),
            sealCommit: kp.sealCommit,
            copOverride: bytes32(0)
        });

        ErrandVault.Auth3009 memory auth = _signAuth3009(
            senderPk,
            sender,
            address(vault),
            1_000_000,
            0,
            block.timestamp + 1 days,
            nonce
        );

        vm.expectRevert(ErrandVault.AuthorizationMismatch.selector);
        vault.createWithAuthorization(params, auth);
    }

    function test_ERR1_RevertWhenRelayerChangesSignedSettings() public {
        (ErrandVault.ErrandParams memory params, ) = _defaultParams(
            4_200_000,
            4_200_000,
            2_000_000,
            uint64(block.timestamp + 30 days),
            bytes32(0),
            keccak256("seed-tamper")
        );
        ErrandVault.Auth3009 memory auth = _signParams(params);

        // Relayer swaps in its own guardian and lifts the threshold so every claim auto-settles.
        // (Memory structs alias, so mutate then restore rather than copying.)
        params.guardian = attacker;
        params.guardianThreshold = 4_200_000;
        vm.prank(relayer);
        vm.expectRevert(ErrandVault.AuthorizationMismatch.selector);
        vault.createWithAuthorization(params, auth);
        params.guardian = guardian;
        params.guardianThreshold = 2_000_000;

        // Every other setting is bound too.
        uint64 signedExpiry = params.expiry;
        params.expiry = uint64(block.timestamp + 3650 days);
        vm.prank(relayer);
        vm.expectRevert(ErrandVault.AuthorizationMismatch.selector);
        vault.createWithAuthorization(params, auth);
        params.expiry = signedExpiry;

        params.payees[0] = pharmacy;
        vm.prank(relayer);
        vm.expectRevert(ErrandVault.AuthorizationMismatch.selector);
        vault.createWithAuthorization(params, auth);
        params.payees[0] = school;

        // The untouched params still fund correctly with the same signature.
        vm.prank(relayer);
        uint256 id = vault.createWithAuthorization(params, auth);
        assertEq(vault.getErrand(id).guardian, guardian);
    }

    function test_ERR1_SignedAuthCannotBeSubmittedToTokenDirectly() public {
        (ErrandVault.ErrandParams memory params, ) = _defaultParams(
            4_200_000,
            4_200_000,
            2_000_000,
            uint64(block.timestamp + 30 days),
            bytes32(0),
            keccak256("seed-frontrun")
        );
        ErrandVault.Auth3009 memory a = _signParams(params);

        // Front-runner replays the signature on the token to strand funds in the vault.
        vm.prank(attacker);
        vm.expectRevert(bytes("Caller must be the payee"));
        tusd8.receiveWithAuthorization(a.from, a.to, a.value, a.validAfter, a.validBefore, a.nonce, a.v, a.r, a.s);

        // A ReceiveWithAuthorization signature is not valid as a TransferWithAuthorization.
        vm.prank(attacker);
        vm.expectRevert(bytes("Invalid EIP-3009 signature"));
        tusd8.transferWithAuthorization(a.from, a.to, a.value, a.validAfter, a.validBefore, a.nonce, a.v, a.r, a.s);

        assertEq(tusd8.balanceOf(address(vault)), 0);

        vm.prank(relayer);
        vault.createWithAuthorization(params, a);
        assertEq(tusd8.balanceOf(address(vault)), 4_200_000);
    }

    // ERR-2
    function test_ERR2_ClaimUnderThresholdAutoSettlesAndRejectsFakeBursar() public {
        (uint256 id, ) = _createDefaultErrand(
            4_200_000,
            3_800_000,
            2_000_000,
            uint64(block.timestamp + 30 days),
            bytes32(0),
            keccak256("seed-2")
        );

        // Fake bursar claim reverts
        vm.prank(attacker);
        vm.expectRevert(ErrandVault.PayeeNotAllowlisted.selector);
        vault.claim(id, 1_500_000, keccak256("FAKE-INV"));

        // Registered pharmacy NOT on this Errand's allowlist reverts
        vm.prank(pharmacy);
        vm.expectRevert(ErrandVault.PayeeNotAllowlisted.selector);
        vault.claim(id, 1_500_000, keccak256("PHARM-INV"));

        // Over per-claim cap reverts
        vm.prank(school);
        vm.expectRevert(ErrandVault.ExceedsPerClaimCap.selector);
        vault.claim(id, 3_900_000, keccak256("OVER-CAP"));

        // Valid claim <= guardianThreshold settles in 1 tx
        vm.prank(school);
        uint256 claimId = vault.claim(id, 1_800_000, keccak256("INV-0419-A"));

        assertEq(tusd8.balanceOf(school), 1_800_000);
        assertEq(vault.getErrand(id).balance, 2_400_000);
        assertEq(uint8(vault.getClaim(claimId).status), uint8(ErrandVault.ClaimStatus.Settled));
    }

    // ERR-3
    function test_ERR3_GuardianApproveAndRejectAboveThreshold() public {
        (uint256 id, ) = _createDefaultErrand(
            4_200_000,
            4_000_000,
            2_000_000,
            uint64(block.timestamp + 30 days),
            bytes32(0),
            keccak256("seed-3")
        );

        // Claim 1: 3.80 tUSD8 > 2.00 threshold -> Pending
        vm.prank(school);
        uint256 c1 = vault.claim(id, 3_800_000, keccak256("INV-0419"));
        assertEq(uint8(vault.getClaim(c1).status), uint8(ErrandVault.ClaimStatus.Pending));
        assertEq(tusd8.balanceOf(school), 0);
        assertEq(vault.totalPendingClaims(), 3_800_000);

        // Attacker cannot approve
        vm.prank(attacker);
        vm.expectRevert(ErrandVault.OnlyGuardian.selector);
        vault.approve(c1);

        // Guardian rejects first to test refund to errand.balance
        vm.prank(guardian);
        vault.reject(c1, keccak256("WRONG_TERM"));
        assertEq(uint8(vault.getClaim(c1).status), uint8(ErrandVault.ClaimStatus.Rejected));
        assertEq(vault.getErrand(id).balance, 4_200_000);
        assertEq(vault.totalPendingClaims(), 0);

        // Claim 2: school resubmits 3.80 tUSD8 -> Guardian approves
        vm.prank(school);
        uint256 c2 = vault.claim(id, 3_800_000, keccak256("INV-0419-TERM2"));
        vm.prank(guardian);
        vault.approve(c2);
        assertEq(uint8(vault.getClaim(c2).status), uint8(ErrandVault.ClaimStatus.Settled));
        assertEq(tusd8.balanceOf(school), 3_800_000);
        assertEq(vault.getErrand(id).balance, 400_000);
    }

    // ERR-4
    function test_ERR4_PermissionlessSweepAfterExpiryAndNoDoubleSweep() public {
        uint64 exp = uint64(block.timestamp + 7 days);
        (uint256 id, ) = _createDefaultErrand(
            4_200_000,
            4_000_000,
            2_000_000,
            exp,
            bytes32(0),
            keccak256("seed-4")
        );

        // Also leave a Pending claim to verify sweep refunds pending + open balance cleanly
        vm.prank(school);
        uint256 pendingClaim = vault.claim(id, 3_000_000, keccak256("INV-PENDING"));

        vm.expectRevert(ErrandVault.ErrandNotExpired.selector);
        vault.sweep(id);

        vm.warp(exp);
        uint256 senderBefore = tusd8.balanceOf(sender);
        vm.prank(relayer);
        vault.sweep(id);

        assertEq(tusd8.balanceOf(sender), senderBefore + 4_200_000);
        assertEq(tusd8.balanceOf(address(vault)), 0);
        assertEq(vault.totalOpenBalances(), 0);
        assertEq(vault.totalPendingClaims(), 0);

        // Second sweep reverts
        vm.expectRevert(ErrandVault.ErrandClosed.selector);
        vault.sweep(id);

        // Guardian cannot approve after closed
        vm.prank(guardian);
        vm.expectRevert(ErrandVault.ErrandClosed.selector);
        vault.approve(pendingClaim);
    }

    // PAY-1
    function test_PAY1_SuspendedPayeeCannotClaimOrBeApproved() public {
        (uint256 id, ) = _createDefaultErrand(
            4_200_000,
            4_000_000,
            2_000_000,
            uint64(block.timestamp + 30 days),
            bytes32(0),
            keccak256("seed-pay1")
        );

        vm.prank(school);
        uint256 pendingId = vault.claim(id, 2_500_000, keccak256("INV-SUSP"));

        // Attestor suspends compromised school key
        vm.prank(attestor);
        registry.suspendPayee(school, keccak256("KEY_COMPROMISED"));

        // Subsequent claim reverts
        vm.prank(school);
        vm.expectRevert(abi.encodeWithSelector(ErrandVault.PayeeNotActive.selector, school));
        vault.claim(id, 500_000, keccak256("INV-AFTER-SUSP"));

        // Even pending claim cannot be approved while suspended
        vm.prank(guardian);
        vm.expectRevert(abi.encodeWithSelector(ErrandVault.PayeeNotActive.selector, school));
        vault.approve(pendingId);

        // Reactivate allows approval
        vm.prank(attestor);
        registry.reactivatePayee(school);
        vm.prank(guardian);
        vault.approve(pendingId);
        assertEq(tusd8.balanceOf(school), 2_500_000);
    }

    // QS-1
    function test_QS1_HybridReclaimSealedAndOneTimeEnforcement() public {
        (uint256 id, WotsTestHelper.Keypair memory kp) = _createDefaultErrand(
            4_200_000,
            4_000_000,
            2_000_000,
            uint64(block.timestamp + 30 days),
            bytes32(0),
            keccak256("seed-qs1")
        );

        bytes32 digest = vault.reclaimDigest(id);
        bytes memory proof = WotsTestHelper.sign(kp, digest);

        // Attacker with valid WOTS+ proof still fails ECDSA sender check
        vm.prank(attacker);
        vm.expectRevert(ErrandVault.OnlySender.selector);
        vault.reclaimSealed(id, proof);

        // Tampered WOTS+ proof fails even from sender
        bytes memory badProof = bytes.concat(proof);
        badProof[100] = bytes1(uint8(badProof[100]) ^ 0xff);
        vm.prank(sender);
        vm.expectRevert(ErrandVault.InvalidWotsSignature.selector);
        vault.reclaimSealed(id, badProof);

        // Valid sender + valid WOTS+ proof succeeds
        uint256 senderBefore = tusd8.balanceOf(sender);
        vm.prank(sender);
        vault.reclaimSealed(id, proof);
        assertEq(tusd8.balanceOf(sender), senderBefore + 4_200_000);
        assertTrue(vault.getErrand(id).sealSpent);

        // Reuse of seal reverts with SealSpent
        vm.prank(sender);
        vm.expectRevert(ErrandVault.SealSpent.selector);
        vault.reclaimSealed(id, proof);
    }

    // AGT-1
    function test_AGT1_DraftOnlyAgentPolicyCannotMoveFunds() public {
        vm.prank(sender);
        agentPolicy.registerSession(agentKey, 500_000, uint64(block.timestamp + 1 days));
        assertFalse(agentPolicy.isAgentKey(agentKey)); // not flagged until it accepts

        vm.prank(agentKey);
        agentPolicy.acceptSession(sender);
        assertTrue(agentPolicy.isAgentKey(agentKey));

        vm.prank(agentKey);
        uint32 n = agentPolicy.draftErrand(keccak256("draft-1"), "SCHOOL_FEES");
        assertEq(n, 1);

        vm.prank(agentKey);
        agentPolicy.recordX402Spend(agentKey, 300_000);

        vm.prank(agentKey);
        vm.expectRevert(AgentPolicy.BudgetExceeded.selector);
        agentPolicy.recordX402Spend(agentKey, 300_000);

        // Agent key cannot call ErrandVault money movement functions
        (uint256 id, WotsTestHelper.Keypair memory kp) = _createDefaultErrand(
            2_000_000,
            2_000_000,
            1_000_000,
            uint64(block.timestamp + 30 days),
            bytes32(0),
            keccak256("seed-agt")
        );
        bytes memory proof = WotsTestHelper.sign(kp, vault.reclaimDigest(id));

        vm.prank(agentKey);
        vm.expectRevert(ErrandVault.AgentCannotMoveFunds.selector);
        vault.claim(id, 500_000, keccak256("INV-AGT"));

        vm.prank(agentKey);
        vm.expectRevert(ErrandVault.AgentCannotMoveFunds.selector);
        vault.reclaimSealed(id, proof);
    }

    function test_AGT1_CannotFlagSomeoneElsesAddress() public {
        (uint256 id, ) = _createDefaultErrand(
            2_000_000,
            2_000_000,
            1_000_000,
            uint64(block.timestamp + 30 days),
            bytes32(0),
            keccak256("seed-grief")
        );

        // Attacker proposes sessions naming the payee and the guardian as "agent keys".
        vm.startPrank(attacker);
        agentPolicy.registerSession(school, 0, uint64(block.timestamp + 1 days));
        agentPolicy.registerSession(guardian, 0, uint64(block.timestamp + 1 days));
        vm.stopPrank();

        assertFalse(agentPolicy.isAgentKey(school));
        assertFalse(agentPolicy.isAgentKey(guardian));

        // Nobody but the named key can accept, and only for the proposing owner.
        vm.prank(attacker);
        vm.expectRevert(AgentPolicy.NoPendingSession.selector);
        agentPolicy.acceptSession(attacker);

        vm.prank(school);
        vm.expectRevert(AgentPolicy.NoPendingSession.selector);
        agentPolicy.acceptSession(sender);

        // Payee and guardian keep working.
        vm.prank(school);
        uint256 claimId = vault.claim(id, 1_500_000, keccak256("INV-GRIEF"));
        vm.prank(guardian);
        vault.approve(claimId);
        assertEq(tusd8.balanceOf(school), 1_500_000);
    }

    function test_AGT1_ActiveSessionCannotBeTakenOverByAnotherOwner() public {
        vm.prank(sender);
        agentPolicy.registerSession(agentKey, 500_000, uint64(block.timestamp + 1 days));
        vm.prank(agentKey);
        agentPolicy.acceptSession(sender);

        vm.prank(attacker);
        vm.expectRevert(AgentPolicy.Unauthorized.selector);
        agentPolicy.registerSession(agentKey, 1, uint64(block.timestamp + 2 days));
    }

    function testFuzz_CreateClaimApproveSweep(
        uint128 amount,
        uint128 cap,
        uint128 threshold,
        uint128 claimAmt
    ) public {
        amount = uint128(bound(amount, 100, 50_000_000));
        cap = uint128(bound(cap, 1, amount));
        threshold = uint128(bound(threshold, 0, cap));
        claimAmt = uint128(bound(claimAmt, 1, cap));

        uint64 exp = uint64(block.timestamp + 14 days);
        (uint256 id, ) = _createDefaultErrand(amount, cap, threshold, exp, bytes32(0), keccak256("fuzz"));

        vm.prank(school);
        uint256 claimId = vault.claim(id, claimAmt, keccak256("FUZZ-INV"));

        if (claimAmt > threshold) {
            vm.prank(guardian);
            vault.approve(claimId);
        }

        assertEq(tusd8.balanceOf(school), claimAmt);
        assertEq(tusd8.balanceOf(address(vault)), amount - claimAmt);

        vm.warp(exp);
        uint256 beforeBal = tusd8.balanceOf(sender);
        vault.sweep(id);
        assertEq(tusd8.balanceOf(sender), beforeBal + (amount - claimAmt));
        assertEq(tusd8.balanceOf(address(vault)), 0);
    }
}
