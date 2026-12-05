// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

interface IPayeeRegistry {
    enum Status {
        Unregistered,
        Active,
        Suspended
    }

    struct PayeeInfo {
        string legalName;
        uint16 category;
        bytes32 attestationHash;
        Status status;
        uint64 registeredAt;
        uint64 updatedAt;
    }

    function isActivePayee(address payoutAddress, uint16 requiredCategory) external view returns (bool);
    function getPayee(address payoutAddress) external view returns (PayeeInfo memory);
}
