// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

library WotsTestHelper {
    struct Keypair {
        bytes32 pubSeed;
        bytes32[67] sk;
        bytes32[67] pk;
        bytes32 sealCommit;
    }

    function deriveKeypair(bytes32 masterSeed, bytes32 pubSeed) internal pure returns (Keypair memory kp) {
        kp.pubSeed = pubSeed;
        for (uint256 i = 0; i < 67; ++i) {
            bytes32 secret = keccak256(abi.encodePacked(masterSeed, pubSeed, uint8(i)));
            kp.sk[i] = secret;
            bytes32 val = secret;
            for (uint256 step = 0; step < 15; ++step) {
                val = keccak256(abi.encodePacked(pubSeed, uint8(i), uint8(step), val));
            }
            kp.pk[i] = val;
        }
        kp.sealCommit = keccak256(abi.encodePacked(pubSeed, kp.pk));
    }

    function sign(Keypair memory kp, bytes32 digest) internal pure returns (bytes memory wotsProof) {
        uint8[67] memory digits = _digits(digest);
        bytes32[67] memory sigChunks;
        for (uint256 i = 0; i < 67; ++i) {
            bytes32 val = kp.sk[i];
            uint256 d = digits[i];
            for (uint256 step = 0; step < d; ++step) {
                val = keccak256(abi.encodePacked(kp.pubSeed, uint8(i), uint8(step), val));
            }
            sigChunks[i] = val;
        }
        wotsProof = abi.encodePacked(kp.pubSeed, sigChunks);
    }

    function _digits(bytes32 digest) private pure returns (uint8[67] memory digits) {
        uint256 csum = 0;
        for (uint256 k = 0; k < 32; ++k) {
            uint8 b = uint8(digest[k]);
            uint8 hi = b >> 4;
            uint8 lo = b & 0x0f;
            digits[2 * k] = hi;
            digits[2 * k + 1] = lo;
            csum += (15 - hi) + (15 - lo);
        }
        digits[64] = uint8((csum >> 8) & 0x0f);
        digits[65] = uint8((csum >> 4) & 0x0f);
        digits[66] = uint8(csum & 0x0f);
    }
}
