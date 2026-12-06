// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test, console2} from "forge-std/Test.sol";
import {IERC3009} from "../src/interfaces/IERC3009.sol";
import {PayeeRegistry} from "../src/PayeeRegistry.sol";
import {WotsVerifier} from "../src/WotsVerifier.sol";
import {AgentPolicy} from "../src/AgentPolicy.sol";
import {ErrandVault} from "../src/ErrandVault.sol";
import {WotsTestHelper} from "./helpers/WotsTestHelper.sol";

/**
 * @title Tusd8ForkTest
 * @notice Fork test against REAL tUSD8 on Aevum Testnet (chain 44005).
 *         Run with: forge test --match-contract Tusd8ForkTest --fork-url https://rpc-test.qday.info --insecure -vv
 */
contract Tusd8ForkTest is Test {
    address internal constant REAL_TUSD8 = 0x456569838f1d43009A91ebA4263147Afd7233483;
    bytes32 internal constant EXPECTED_DOMAIN_SEPARATOR =
        0x7838e6c46f8f9874236c9747d9896552a03d22c7c3e701b198879de2cb658022;
    bytes32 internal constant RECEIVE_WITH_AUTHORIZATION_TYPEHASH =
        keccak256("ReceiveWithAuthorization(address from,address to,uint256 value,uint256 validAfter,uint256 validBefore,bytes32 nonce)");

    IERC3009 public tusd8 = IERC3009(REAL_TUSD8);
    PayeeRegistry public registry;
    WotsVerifier public wots;
    AgentPolicy public agentPolicy;
    ErrandVault public vault;

    uint256 internal senderPk = 0xA11CE99;
    address internal sender = vm.addr(senderPk);
    address internal guardian = makeAddr("fork-guardian");
    address internal attestor = makeAddr("fork-attestor");
    address internal school = makeAddr("fork-greenfield");
    address internal relayer = makeAddr("fork-relayer");

    function setUp() public {
        // Only run fork assertions when actually on a fork of chain 44005
        if (REAL_TUSD8.code.length == 0) {
            return;
        }
        registry = new PayeeRegistry(attestor);
        wots = new WotsVerifier();
        agentPolicy = new AgentPolicy();
        vault = new ErrandVault(REAL_TUSD8, address(registry), address(wots), address(agentPolicy));

        vm.prank(attestor);
        registry.registerPayee(school, 1, keccak256("CAC-GREENFIELD-FORK"), "Greenfield College Ltd");
    }

    function test_Fork_RealTUSD8MetadataAndEIP3009Flow() public {
        if (REAL_TUSD8.code.length == 0) {
            console2.log("Skipping Tusd8ForkTest: run with --fork-url https://rpc-test.qday.info --insecure");
            return;
        }

        assertEq(block.chainid, 44005);
        assertEq(tusd8.name(), "tUSD8");
        assertEq(tusd8.decimals(), 6);
        assertEq(tusd8.DOMAIN_SEPARATOR(), EXPECTED_DOMAIN_SEPARATOR);

        // Deal 5.00 tUSD8 to sender on the fork (FiatToken proxy balance slot)
        deal(REAL_TUSD8, sender, 5_000_000);
        assertEq(tusd8.balanceOf(sender), 5_000_000);

        uint128 errandAmt = 4_200_000; // 4.20 tUSD8
        WotsTestHelper.Keypair memory kp;
        uint256 id;
        {
            bytes32 pubSeed = keccak256(abi.encodePacked(sender, keccak256("fork-seal-salt-1"), block.chainid, address(vault)));
            kp = WotsTestHelper.deriveKeypair(keccak256("fork-master"), pubSeed);

            address[] memory payees = new address[](1);
            payees[0] = school;
            ErrandVault.ErrandParams memory params = ErrandVault.ErrandParams({
                sender: sender,
                guardian: guardian,
                purpose: keccak256("SCHOOL_FEES"),
                payeeCategory: 1,
                payees: payees,
                amount: errandAmt,
                perClaimCap: 4_000_000,
                guardianThreshold: 2_000_000,
                expiry: uint64(block.timestamp + 30 days),
                sealCommit: kp.sealCommit,
                copOverride: bytes32(0)
            });
            bytes32 nonce = vault.errandAuthNonce(params);

            ErrandVault.Auth3009 memory auth;
            {
                bytes32 structHash = keccak256(
                    abi.encode(
                        RECEIVE_WITH_AUTHORIZATION_TYPEHASH,
                        sender,
                        address(vault),
                        uint256(errandAmt),
                        uint256(0),
                        block.timestamp + 1 hours,
                        nonce
                    )
                );
                bytes32 digest = keccak256(abi.encodePacked("\x19\x01", tusd8.DOMAIN_SEPARATOR(), structHash));
                (uint8 v, bytes32 r, bytes32 s) = vm.sign(senderPk, digest);
                auth = ErrandVault.Auth3009({
                    from: sender,
                    to: address(vault),
                    value: errandAmt,
                    validAfter: 0,
                    validBefore: block.timestamp + 1 hours,
                    nonce: nonce,
                    v: v,
                    r: r,
                    s: s
                });
            }

            vm.prank(relayer);
            id = vault.createWithAuthorization(params, auth);
        }

        assertEq(tusd8.balanceOf(address(vault)), errandAmt);
        assertEq(tusd8.balanceOf(sender), 800_000);

        // Partial claim under threshold settles in real tUSD8
        vm.prank(school);
        vault.claim(id, 1_500_000, keccak256("FORK-INV-01"));
        assertEq(tusd8.balanceOf(school), 1_500_000);

        // Early reclaim using one-time WOTS+ signature returns remaining 2.70 tUSD8
        bytes memory wotsProof = WotsTestHelper.sign(kp, vault.reclaimDigest(id));
        uint256 gasBefore = gasleft();
        vm.prank(sender);
        vault.reclaimSealed(id, wotsProof);
        uint256 reclaimGas = gasBefore - gasleft();
        console2.log("Fork reclaimSealed gas used (with WOTS+ + real tUSD8):", reclaimGas);

        assertEq(tusd8.balanceOf(sender), 3_500_000);
        assertEq(tusd8.balanceOf(address(vault)), 0);
    }
}
