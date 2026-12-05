// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {P256} from "@openzeppelin/contracts/utils/cryptography/P256.sol";
import {Base64} from "@openzeppelin/contracts/utils/Base64.sol";

/**
 * @title PasskeyGuardianAccount
 * @notice ERC-4337 v0.7 smart account bound to a WebAuthn P-256 passkey (BEN-1).
 *         Enables beneficiaries ("Mama Tunde") to approve or reject Errand claims
 *         via Face ID / fingerprint with zero seed phrases and zero wallet extensions.
 *         Supports both EntryPoint v0.7 validateUserOp() and relayed executeWithPasskey().
 */
contract PasskeyGuardianAccount {
    struct PackedUserOperation {
        address sender;
        uint256 nonce;
        bytes initCode;
        bytes callData;
        bytes32 accountGasLimits;
        uint256 preVerificationGas;
        bytes32 gasFees;
        bytes paymasterAndData;
        bytes signature;
    }

    struct WebAuthnAuth {
        bytes32 r;
        bytes32 s;
        bytes authenticatorData;
        string clientDataJSONPre;
        string clientDataJSONPost;
    }

    uint256 internal constant SIG_VALIDATION_FAILED = 1;

    address public immutable entryPoint;
    bytes32 public immutable qx;
    bytes32 public immutable qy;
    uint256 public replayNonce;

    event PasskeyExecuted(address indexed dest, uint256 value, uint256 indexed nonce);

    error OnlyEntryPoint();
    error InvalidPublicKey();
    error InvalidSignature();
    error ExecutionFailed();

    constructor(address entryPointAddress, bytes32 pubKeyX, bytes32 pubKeyY) {
        if (entryPointAddress == address(0)) revert OnlyEntryPoint();
        if (!P256.isValidPublicKey(pubKeyX, pubKeyY)) revert InvalidPublicKey();
        entryPoint = entryPointAddress;
        qx = pubKeyX;
        qy = pubKeyY;
    }

    receive() external payable {}

    modifier onlyEntryPoint() {
        if (msg.sender != entryPoint) revert OnlyEntryPoint();
        _;
    }

    /**
     * @notice ERC-4337 v0.7 validateUserOp hook.
     */
    function validateUserOp(
        PackedUserOperation calldata userOp,
        bytes32 userOpHash,
        uint256 missingAccountFunds
    ) external onlyEntryPoint returns (uint256 validationData) {
        if (!_verifyWebAuthn(userOpHash, userOp.signature)) {
            return SIG_VALIDATION_FAILED;
        }
        if (missingAccountFunds > 0) {
            (bool ok, ) = payable(entryPoint).call{value: missingAccountFunds}("");
            (ok);
        }
        return 0;
    }

    /**
     * @notice EntryPoint execution target for ERC-4337 UserOperations.
     */
    function execute(address dest, uint256 value, bytes calldata data) external onlyEntryPoint {
        _call(dest, value, data);
        emit PasskeyExecuted(dest, value, replayNonce);
    }

    /**
     * @notice Direct gasless meta-transaction execution via Idira relayer,
     *         using the exact same WebAuthn P-256 signature verification.
     */
    function executeWithPasskey(
        address dest,
        uint256 value,
        bytes calldata data,
        bytes calldata signature
    ) external {
        uint256 currentNonce = replayNonce;
        bytes32 challenge = keccak256(
            abi.encodePacked(address(this), block.chainid, currentNonce, dest, value, keccak256(data))
        );
        if (!_verifyWebAuthn(challenge, signature)) revert InvalidSignature();
        replayNonce = currentNonce + 1;
        _call(dest, value, data);
        emit PasskeyExecuted(dest, value, currentNonce);
    }

    function computePasskeyChallenge(
        address dest,
        uint256 value,
        bytes calldata data
    ) external view returns (bytes32) {
        return keccak256(
            abi.encodePacked(address(this), block.chainid, replayNonce, dest, value, keccak256(data))
        );
    }

    function _verifyWebAuthn(bytes32 challenge, bytes calldata signature) internal view returns (bool) {
        if (signature.length == 0) return false;
        WebAuthnAuth memory auth = abi.decode(signature, (WebAuthnAuth));
        if (auth.authenticatorData.length < 37) return false;
        // Require User Present (UP, bit 0) flag in authenticatorData[32]
        if ((uint8(auth.authenticatorData[32]) & 0x01) == 0) return false;

        string memory challengeB64 = Base64.encodeURL(abi.encodePacked(challenge));
        bytes memory clientDataJSON = abi.encodePacked(
            auth.clientDataJSONPre,
            challengeB64,
            auth.clientDataJSONPost
        );
        bytes32 clientHash = sha256(clientDataJSON);
        bytes32 msgHash = sha256(abi.encodePacked(auth.authenticatorData, clientHash));

        return P256.verify(msgHash, auth.r, auth.s, qx, qy);
    }

    function _call(address dest, uint256 value, bytes calldata data) internal {
        (bool success, bytes memory result) = dest.call{value: value}(data);
        if (!success) {
            if (result.length > 0) {
                assembly {
                    revert(add(result, 32), mload(result))
                }
            }
            revert ExecutionFailed();
        }
    }
}
