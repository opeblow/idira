// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

interface IWotsVerifier {
    function verify(
        bytes32 digest,
        bytes32 sealCommit,
        bytes calldata wotsProof
    ) external pure returns (bool);
}
