// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IPayeeRegistry} from "./interfaces/IPayeeRegistry.sol";

/**
 * @title PayeeRegistry
 * @notice On-chain allowlist of verified institutions (schools, clinics, pharmacies, landlords)
 *         attested by the Idira attestor multisig. Only Active payees can claim Errand funds.
 */
contract PayeeRegistry is IPayeeRegistry {
    uint16 public constant CATEGORY_SCHOOL = 1;
    uint16 public constant CATEGORY_CLINIC = 2;
    uint16 public constant CATEGORY_PHARMACY = 3;
    uint16 public constant CATEGORY_LANDLORD = 4;

    address public attestor;
    address public pendingAttestor;

    mapping(address => PayeeInfo) private _payees;
    address[] private _payeeList;
    mapping(address => bool) private _knownPayee;

    event PayeeRegistered(
        address indexed payoutAddress,
        uint16 indexed category,
        bytes32 attestationHash,
        string legalName
    );
    event PayeeSuspended(address indexed payoutAddress, bytes32 reason);
    event PayeeReactivated(address indexed payoutAddress);
    event AttestorTransferStarted(address indexed currentAttestor, address indexed newAttestor);
    event AttestorTransferred(address indexed previousAttestor, address indexed newAttestor);

    error OnlyAttestor();
    error InvalidAddress();
    error InvalidCategory();
    error InvalidAttestation();
    error InvalidLegalName();
    error PayeeNotActive();
    error PayeeNotSuspended();

    modifier onlyAttestor() {
        if (msg.sender != attestor) revert OnlyAttestor();
        _;
    }

    constructor(address initialAttestor) {
        if (initialAttestor == address(0)) revert InvalidAddress();
        attestor = initialAttestor;
        emit AttestorTransferred(address(0), initialAttestor);
    }

    function registerPayee(
        address payoutAddress,
        uint16 category,
        bytes32 attestationHash,
        string calldata legalName
    ) external onlyAttestor {
        if (payoutAddress == address(0)) revert InvalidAddress();
        if (category < CATEGORY_SCHOOL || category > CATEGORY_LANDLORD) revert InvalidCategory();
        if (attestationHash == bytes32(0)) revert InvalidAttestation();
        if (bytes(legalName).length == 0) revert InvalidLegalName();

        uint64 nowTs = uint64(block.timestamp);
        uint64 createdAt = _knownPayee[payoutAddress] ? _payees[payoutAddress].registeredAt : nowTs;

        _payees[payoutAddress] = PayeeInfo({
            legalName: legalName,
            category: category,
            attestationHash: attestationHash,
            status: Status.Active,
            registeredAt: createdAt,
            updatedAt: nowTs
        });

        if (!_knownPayee[payoutAddress]) {
            _knownPayee[payoutAddress] = true;
            _payeeList.push(payoutAddress);
        }

        emit PayeeRegistered(payoutAddress, category, attestationHash, legalName);
    }

    function suspendPayee(address payoutAddress, bytes32 reason) external onlyAttestor {
        PayeeInfo storage info = _payees[payoutAddress];
        if (info.status != Status.Active) revert PayeeNotActive();
        info.status = Status.Suspended;
        info.updatedAt = uint64(block.timestamp);
        emit PayeeSuspended(payoutAddress, reason);
    }

    function reactivatePayee(address payoutAddress) external onlyAttestor {
        PayeeInfo storage info = _payees[payoutAddress];
        if (info.status != Status.Suspended) revert PayeeNotSuspended();
        info.status = Status.Active;
        info.updatedAt = uint64(block.timestamp);
        emit PayeeReactivated(payoutAddress);
    }

    function transferAttestor(address newAttestor) external onlyAttestor {
        if (newAttestor == address(0)) revert InvalidAddress();
        pendingAttestor = newAttestor;
        emit AttestorTransferStarted(attestor, newAttestor);
    }

    function acceptAttestor() external {
        if (msg.sender != pendingAttestor) revert OnlyAttestor();
        address prev = attestor;
        attestor = pendingAttestor;
        pendingAttestor = address(0);
        emit AttestorTransferred(prev, attestor);
    }

    function isActivePayee(address payoutAddress, uint16 requiredCategory) external view returns (bool) {
        PayeeInfo storage info = _payees[payoutAddress];
        if (info.status != Status.Active) return false;
        if (requiredCategory != 0 && info.category != requiredCategory) return false;
        return true;
    }

    function getPayee(address payoutAddress) external view returns (PayeeInfo memory) {
        return _payees[payoutAddress];
    }

    function payeeCount() external view returns (uint256) {
        return _payeeList.length;
    }

    function payeeAt(uint256 index) external view returns (address) {
        return _payeeList[index];
    }
}
