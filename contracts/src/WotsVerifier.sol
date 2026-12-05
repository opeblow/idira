// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IWotsVerifier} from "./interfaces/IWotsVerifier.sol";

/**
 * @title WotsVerifier
 * @notice Post-quantum Winternitz One-Time Signature Plus (WOTS+) verifier on EVM.
 * @dev Parameters: n = 32 bytes, w = 16 (base-16 nibbles), l1 = 64 message nibbles,
 *      l2 = 3 checksum nibbles, total l = 67 chains.
 *      Proof encoding (2176 bytes): [0..32) = pubSeed (32B), [32..2176) = 67 x bytes32 sig chunks.
 *      Commitment: sealCommit = keccak256(abi.encodePacked(pubSeed, pk[0..66])).
 *      Adapted from poqeth (Kysil et al., ethresear.ch/t/21554).
 */
contract WotsVerifier is IWotsVerifier {
    uint256 public constant W = 16;
    uint256 public constant L1 = 64;
    uint256 public constant L2 = 3;
    uint256 public constant L = 67;
    uint256 public constant PROOF_LENGTH = 32 + 67 * 32; // 2176 bytes

    function verify(
        bytes32 digest,
        bytes32 sealCommit,
        bytes calldata wotsProof
    ) external pure returns (bool) {
        if (sealCommit == bytes32(0)) return false;
        if (wotsProof.length != PROOF_LENGTH) return false;

        bytes32 pubSeed;
        assembly {
            pubSeed := calldataload(wotsProof.offset)
        }

        uint8[67] memory digits = _messageAndChecksumDigits(digest);
        bytes32[67] memory pk;

        uint256 sigOffset = 32;
        for (uint256 i = 0; i < L; ++i) {
            bytes32 val;
            uint256 wordOffset = sigOffset + i * 32;
            assembly {
                val := calldataload(add(wotsProof.offset, wordOffset))
            }
            uint256 d = digits[i];
            // Complete remaining (W - 1 - d) steps of the hash chain
            for (uint256 step = d; step < 15; ++step) {
                val = keccak256(abi.encodePacked(pubSeed, uint8(i), uint8(step), val));
            }
            pk[i] = val;
        }

        bytes32 recoveredCommit = keccak256(abi.encodePacked(pubSeed, pk));
        return recoveredCommit == sealCommit;
    }

    function _messageAndChecksumDigits(bytes32 digest) internal pure returns (uint8[67] memory digits) {
        uint256 csum = 0;
        for (uint256 k = 0; k < 32; ++k) {
            uint8 b = uint8(digest[k]);
            uint8 hi = b >> 4;
            uint8 lo = b & 0x0f;
            digits[2 * k] = hi;
            digits[2 * k + 1] = lo;
            csum += (15 - hi) + (15 - lo);
        }
        // Max csum = 64 * 15 = 960 < 4096 (3 base-16 nibbles, big-endian)
        digits[64] = uint8((csum >> 8) & 0x0f);
        digits[65] = uint8((csum >> 4) & 0x0f);
        digits[66] = uint8(csum & 0x0f);
    }
}
