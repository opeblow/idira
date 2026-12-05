// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test, console2} from "forge-std/Test.sol";
import {WotsVerifier} from "../src/WotsVerifier.sol";
import {WotsTestHelper} from "./helpers/WotsTestHelper.sol";

contract WotsVerifierTest is Test {
    WotsVerifier public verifier;

    function setUp() public {
        verifier = new WotsVerifier();
    }

    function test_VerifyValidSignatureAndMeasureGas() public view {
        WotsTestHelper.Keypair memory kp = WotsTestHelper.deriveKeypair(
            keccak256("master-seed-1"),
            keccak256("pub-seed-1")
        );
        bytes32 digest = keccak256(abi.encodePacked(uint256(1), "RECLAIM", block.chainid, address(this)));
        bytes memory proof = WotsTestHelper.sign(kp, digest);

        assertEq(proof.length, 2176);

        uint256 gasBefore = gasleft();
        bool ok = verifier.verify(digest, kp.sealCommit, proof);
        uint256 gasUsed = gasBefore - gasleft();
        console2.log("WOTS+ verify gas used:", gasUsed);
        assertTrue(ok);
    }

    function test_RejectTamperedDigest() public view {
        WotsTestHelper.Keypair memory kp = WotsTestHelper.deriveKeypair(
            keccak256("master-seed-2"),
            keccak256("pub-seed-2")
        );
        bytes32 digest = keccak256("reclaim-msg");
        bytes memory proof = WotsTestHelper.sign(kp, digest);
        assertFalse(verifier.verify(keccak256("other-msg"), kp.sealCommit, proof));
    }

    function test_RejectTamperedSignatureByte() public view {
        WotsTestHelper.Keypair memory kp = WotsTestHelper.deriveKeypair(
            keccak256("master-seed-3"),
            keccak256("pub-seed-3")
        );
        bytes32 digest = keccak256("reclaim-msg-3");
        bytes memory proof = WotsTestHelper.sign(kp, digest);
        proof[64] = bytes1(uint8(proof[64]) ^ 0x01);
        assertFalse(verifier.verify(digest, kp.sealCommit, proof));
    }

    function test_RejectTamperedPubSeed() public view {
        WotsTestHelper.Keypair memory kp = WotsTestHelper.deriveKeypair(
            keccak256("master-seed-4"),
            keccak256("pub-seed-4")
        );
        bytes32 digest = keccak256("reclaim-msg-4");
        bytes memory proof = WotsTestHelper.sign(kp, digest);
        proof[0] = bytes1(uint8(proof[0]) ^ 0xff);
        assertFalse(verifier.verify(digest, kp.sealCommit, proof));
    }

    function test_RejectInvalidLengthOrZeroCommit() public view {
        WotsTestHelper.Keypair memory kp = WotsTestHelper.deriveKeypair(
            keccak256("master-seed-5"),
            keccak256("pub-seed-5")
        );
        bytes32 digest = keccak256("reclaim-msg-5");
        bytes memory proof = WotsTestHelper.sign(kp, digest);
        assertFalse(verifier.verify(digest, bytes32(0), proof));
        assertFalse(verifier.verify(digest, kp.sealCommit, hex"1234"));
    }

    function testFuzz_ValidAndTampered(bytes32 masterSeed, bytes32 pubSeed, bytes32 digest, uint16 flipIdx) public view {
        WotsTestHelper.Keypair memory kp = WotsTestHelper.deriveKeypair(masterSeed, pubSeed);
        bytes memory proof = WotsTestHelper.sign(kp, digest);
        assertTrue(verifier.verify(digest, kp.sealCommit, proof));

        uint256 idx = uint256(flipIdx) % proof.length;
        proof[idx] = bytes1(uint8(proof[idx]) ^ 0x42);
        assertFalse(verifier.verify(digest, kp.sealCommit, proof));
    }
}
