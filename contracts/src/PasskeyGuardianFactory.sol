// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Create2} from "@openzeppelin/contracts/utils/Create2.sol";
import {PasskeyGuardianAccount} from "./PasskeyGuardianAccount.sol";

/**
 * @title PasskeyGuardianFactory
 * @notice Deterministic CREATE2 factory for ERC-4337 PasskeyGuardianAccount instances.
 *         Allows senders to assign a counterfactual guardian address before the
 *         beneficiary has even opened their phone, or deploy on first approval.
 */
contract PasskeyGuardianFactory {
    address public immutable entryPoint;

    event GuardianAccountCreated(
        address indexed account,
        bytes32 indexed qx,
        bytes32 indexed qy,
        bytes32 salt
    );

    constructor(address entryPointAddress) {
        entryPoint = entryPointAddress;
    }

    function createAccount(
        bytes32 qx,
        bytes32 qy,
        bytes32 salt
    ) external returns (PasskeyGuardianAccount account) {
        address addr = getAddress(qx, qy, salt);
        if (addr.code.length > 0) {
            return PasskeyGuardianAccount(payable(addr));
        }
        account = new PasskeyGuardianAccount{salt: salt}(entryPoint, qx, qy);
        emit GuardianAccountCreated(address(account), qx, qy, salt);
    }

    function getAddress(
        bytes32 qx,
        bytes32 qy,
        bytes32 salt
    ) public view returns (address) {
        bytes32 bytecodeHash = keccak256(
            abi.encodePacked(
                type(PasskeyGuardianAccount).creationCode,
                abi.encode(entryPoint, qx, qy)
            )
        );
        return Create2.computeAddress(salt, bytecodeHash);
    }
}
