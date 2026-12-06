// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {P256} from "@openzeppelin/contracts/utils/cryptography/P256.sol";
import {Base64} from "@openzeppelin/contracts/utils/Base64.sol";
import {PasskeyGuardianAccount} from "../src/PasskeyGuardianAccount.sol";
import {PasskeyGuardianFactory} from "../src/PasskeyGuardianFactory.sol";
import {PayeeRegistry} from "../src/PayeeRegistry.sol";
import {WotsVerifier} from "../src/WotsVerifier.sol";
import {AgentPolicy} from "../src/AgentPolicy.sol";
import {ErrandVault} from "../src/ErrandVault.sol";
import {MockTUSD8} from "./mocks/MockTUSD8.sol";
import {WotsTestHelper} from "./helpers/WotsTestHelper.sol";

contract PasskeyGuardianTest is Test {
    uint256 internal constant P256_HALF_N =
        0x7fffffff800000007fffffffffffffffde737d56d38bcf4279dce5617e3192a8;

    PasskeyGuardianFactory public factory;
    MockTUSD8 public tusd8;
    PayeeRegistry public registry;
    WotsVerifier public wots;
    AgentPolicy public agentPolicy;
    ErrandVault public vault;

    address internal entryPoint = makeAddr("entryPoint");
    address internal attestor = makeAddr("attestor");
    address internal school = makeAddr("school");
    uint256 internal senderPk = 0xA11CE;
    address internal sender = vm.addr(senderPk);

    uint256 internal p256Pk = 0x123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef;

    function setUp() public {
        factory = new PasskeyGuardianFactory(entryPoint);
        tusd8 = new MockTUSD8();
        registry = new PayeeRegistry(attestor);
        wots = new WotsVerifier();
        agentPolicy = new AgentPolicy();
        vault = new ErrandVault(address(tusd8), address(registry), address(wots), address(agentPolicy));

        vm.prank(attestor);
        registry.registerPayee(school, 1, keccak256("ATT"), "Greenfield College Ltd");
        tusd8.mint(sender, 10_000_000);
    }

    function test_BEN1_PasskeyGuardianApprovesPendingClaim() public {
        PasskeyGuardianAccount account;
        {
            (uint256 qxUint, uint256 qyUint) = vm.publicKeyP256(p256Pk);
            bytes32 qx = bytes32(qxUint);
            bytes32 qy = bytes32(qyUint);
            bytes32 salt = keccak256("mama-tunde-device-1");

            address counterfactual = factory.getAddress(qx, qy, salt);
            account = factory.createAccount(qx, qy, salt);
            assertEq(address(account), counterfactual);
        }

        uint256 errandId;
        {
            WotsTestHelper.Keypair memory kp = WotsTestHelper.deriveKeypair(keccak256("s"), keccak256("p"));
            address[] memory payees = new address[](1);
            payees[0] = school;

            ErrandVault.ErrandParams memory params = ErrandVault.ErrandParams({
                sender: sender,
                guardian: address(account),
                purpose: keccak256("SCHOOL_FEES"),
                payeeCategory: 1,
                payees: payees,
                amount: 4_200_000,
                perClaimCap: 4_000_000,
                guardianThreshold: 2_000_000,
                expiry: uint64(block.timestamp + 30 days),
                sealCommit: kp.sealCommit,
                copOverride: bytes32(0)
            });
            bytes32 nonce = vault.errandAuthNonce(params);

            bytes32 structHash = keccak256(
                abi.encode(
                    tusd8.RECEIVE_WITH_AUTHORIZATION_TYPEHASH(),
                    sender,
                    address(vault),
                    uint256(4_200_000),
                    uint256(0),
                    block.timestamp + 1 hours,
                    nonce
                )
            );
            bytes32 digest = keccak256(abi.encodePacked("\x19\x01", tusd8.DOMAIN_SEPARATOR(), structHash));
            (uint8 v, bytes32 r, bytes32 s) = vm.sign(senderPk, digest);

            errandId = vault.createWithAuthorization(
                params,
                ErrandVault.Auth3009({
                    from: sender,
                    to: address(vault),
                    value: 4_200_000,
                    validAfter: 0,
                    validBefore: block.timestamp + 1 hours,
                    nonce: nonce,
                    v: v,
                    r: r,
                    s: s
                })
            );
        }

        vm.prank(school);
        uint256 claimId = vault.claim(errandId, 3_800_000, keccak256("INV-0419"));

        bytes memory callData = abi.encodeWithSelector(ErrandVault.approve.selector, claimId);
        bytes memory sig;
        {
            bytes32 challenge = account.computePasskeyChallenge(address(vault), 0, callData);
            bytes memory authData = new bytes(37);
            authData[32] = 0x05;

            string memory pre = '{"type":"webauthn.get","challenge":"';
            string memory post = '","origin":"https://idira.app","crossOrigin":false}';
            bytes memory clientDataJSON = abi.encodePacked(pre, Base64.encodeURL(abi.encodePacked(challenge)), post);
            bytes32 webauthnHash = sha256(abi.encodePacked(authData, sha256(clientDataJSON)));

            (bytes32 pr, bytes32 ps) = vm.signP256(p256Pk, webauthnHash);
            if (uint256(ps) > P256_HALF_N) {
                ps = bytes32(P256.N - uint256(ps));
            }

            sig = abi.encode(
                PasskeyGuardianAccount.WebAuthnAuth({
                    r: pr,
                    s: ps,
                    authenticatorData: authData,
                    clientDataJSONPre: pre,
                    clientDataJSONPost: post
                })
            );
        }

        account.executeWithPasskey(address(vault), 0, callData, sig);
        assertEq(tusd8.balanceOf(school), 3_800_000);
        assertEq(uint8(vault.getClaim(claimId).status), uint8(ErrandVault.ClaimStatus.Settled));

        vm.expectRevert(PasskeyGuardianAccount.InvalidSignature.selector);
        account.executeWithPasskey(address(vault), 0, callData, sig);
    }
}
