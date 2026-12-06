// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {IERC3009} from "./interfaces/IERC3009.sol";
import {IPayeeRegistry} from "./interfaces/IPayeeRegistry.sol";
import {IWotsVerifier} from "./interfaces/IWotsVerifier.sol";

interface IAgentKeyCheck {
    function isAgentKey(address key) external view returns (bool);
}

/**
 * @title ErrandVault
 * @notice Purpose-bound remittance vault holding tUSD8 envelopes ("Errands").
 *         Enforces Invariants I-1 (conservation), I-2 (purpose integrity),
 *         I-3 (per-claim cap & guardian threshold), and I-4 (one-time WOTS+ seal).
 */
contract ErrandVault is ReentrancyGuard {
    enum ClaimStatus {
        None,
        Pending,
        Settled,
        Rejected
    }

    struct Errand {
        address sender;
        address guardian;
        bytes32 purpose;
        uint16 payeeCategory;
        uint128 balance;
        uint128 pendingAmount;
        uint128 perClaimCap;
        uint128 guardianThreshold;
        uint64 expiry;
        bytes32 sealCommit;
        bool sealSpent;
        bool closed;
        bytes32 copOverride;
        address[] payees;
    }

    struct ErrandParams {
        address sender;
        address guardian;
        bytes32 purpose;
        uint16 payeeCategory;
        address[] payees;
        uint128 amount;
        uint128 perClaimCap;
        uint128 guardianThreshold;
        uint64 expiry;
        bytes32 sealCommit;
        bytes32 copOverride;
    }

    struct Auth3009 {
        address from;
        address to;
        uint256 value;
        uint256 validAfter;
        uint256 validBefore;
        bytes32 nonce;
        uint8 v;
        bytes32 r;
        bytes32 s;
    }

    struct Claim {
        uint256 errandId;
        address payee;
        uint128 amount;
        bytes32 invoiceRefHash;
        ClaimStatus status;
    }

    IERC3009 public immutable tUSD8;
    IPayeeRegistry public immutable payeeRegistry;
    IWotsVerifier public immutable wotsVerifier;
    IAgentKeyCheck public immutable agentPolicy;

    /// @notice Domain tag mixed into the EIP-3009 nonce so it commits to the full ErrandParams.
    bytes32 public constant ERRAND_AUTH_TAG = keccak256("IDIRA_ERRAND_AUTH_V1");

    uint256 public nextErrandId = 1;
    uint256 public nextClaimId = 1;
    uint256 public totalOpenBalances;
    uint256 public totalPendingClaims;

    mapping(uint256 => Errand) private _errands;
    mapping(uint256 => mapping(address => bool)) public isAllowlistedPayee;
    mapping(uint256 => Claim) private _claims;

    event ErrandCreated(
        uint256 indexed id,
        address indexed sender,
        bytes32 indexed purpose,
        uint128 amount,
        uint64 expiry,
        bytes32 sealCommit,
        address guardian,
        uint16 payeeCategory,
        uint128 perClaimCap,
        uint128 guardianThreshold,
        bytes32 copOverride,
        address[] payees
    );
    event ClaimSubmitted(
        uint256 indexed claimId,
        uint256 indexed id,
        address indexed payee,
        uint128 amount,
        bytes32 invoiceRefHash
    );
    event ClaimSettled(uint256 indexed claimId, address indexed payee, uint128 amount);
    event ClaimRefused(uint256 indexed claimId, bytes32 reasonCode);
    event ErrandSwept(uint256 indexed id, uint128 amount);
    event ErrandReclaimed(uint256 indexed id, uint128 amount, bool pqSealed);

    error InvalidSender();
    error InvalidGuardian();
    error InvalidAmount();
    error InvalidExpiry();
    error InvalidSealCommit();
    error InvalidPayeeList();
    error PayeeNotActive(address payee);
    error AuthorizationMismatch();
    error FundingShortfall();
    error ErrandNotFound();
    error ErrandClosed();
    error ErrandExpired();
    error ErrandNotExpired();
    error PayeeNotAllowlisted();
    error ExceedsPerClaimCap();
    error InsufficientErrandBalance();
    error InvalidInvoiceRef();
    error ClaimNotPending();
    error OnlyGuardian();
    error OnlySender();
    error SealSpent();
    error InvalidWotsSignature();
    error AgentCannotMoveFunds();
    error TransferFailed();

    constructor(
        address tusd8Address,
        address payeeRegistryAddress,
        address wotsVerifierAddress,
        address agentPolicyAddress
    ) {
        if (
            tusd8Address == address(0) ||
            payeeRegistryAddress == address(0) ||
            wotsVerifierAddress == address(0)
        ) revert InvalidSender();

        tUSD8 = IERC3009(tusd8Address);
        payeeRegistry = IPayeeRegistry(payeeRegistryAddress);
        wotsVerifier = IWotsVerifier(wotsVerifierAddress);
        agentPolicy = IAgentKeyCheck(agentPolicyAddress);
    }

    modifier notAgent() {
        if (address(agentPolicy) != address(0) && agentPolicy.isAgentKey(msg.sender)) {
            revert AgentCannotMoveFunds();
        }
        _;
    }

    /**
     * @notice The EIP-3009 nonce a sender must sign to fund `p`.
     * @dev Binding the nonce to every Errand setting means the signature authorizes
     *      exactly these payees, caps, guardian, expiry and seal: a relayer (or anyone
     *      who sees the signature) cannot pair it with different settings.
     */
    function errandAuthNonce(ErrandParams calldata p) public view returns (bytes32) {
        return keccak256(abi.encode(ERRAND_AUTH_TAG, block.chainid, address(this), p));
    }

    /**
     * @notice Create and fund an Errand in a single gasless EIP-3009 authorization.
     * @dev Uses receiveWithAuthorization, which the token only accepts from the payee
     *      (this vault). The signed authorization therefore cannot be submitted to the
     *      token directly to strand funds in the vault without an Errand record.
     */
    function createWithAuthorization(
        ErrandParams calldata p,
        Auth3009 calldata a
    ) external nonReentrant notAgent returns (uint256 id) {
        if (a.from != p.sender || a.to != address(this) || a.value != p.amount) {
            revert AuthorizationMismatch();
        }
        if (a.nonce != errandAuthNonce(p)) revert AuthorizationMismatch();

        id = _createErrandRecord(p);

        uint256 balBefore = tUSD8.balanceOf(address(this));
        tUSD8.receiveWithAuthorization(
            a.from,
            a.to,
            a.value,
            a.validAfter,
            a.validBefore,
            a.nonce,
            a.v,
            a.r,
            a.s
        );
        uint256 received = tUSD8.balanceOf(address(this)) - balBefore;
        if (received != p.amount) revert FundingShortfall();
    }

    /**
     * @notice Submit a payee claim against an open Errand.
     *         Auto-settles if amount <= guardianThreshold; otherwise enters Pending.
     */
    function claim(
        uint256 id,
        uint128 amount,
        bytes32 invoiceRefHash
    ) external nonReentrant notAgent returns (uint256 claimId) {
        Errand storage e = _errands[id];
        if (e.sender == address(0)) revert ErrandNotFound();
        if (e.closed) revert ErrandClosed();
        if (block.timestamp >= e.expiry) revert ErrandExpired();
        if (!isAllowlistedPayee[id][msg.sender]) revert PayeeNotAllowlisted();
        if (!payeeRegistry.isActivePayee(msg.sender, e.payeeCategory)) {
            revert PayeeNotActive(msg.sender);
        }
        if (amount == 0) revert InvalidAmount();
        if (amount > e.perClaimCap) revert ExceedsPerClaimCap();
        if (amount > e.balance) revert InsufficientErrandBalance();
        if (invoiceRefHash == bytes32(0)) revert InvalidInvoiceRef();

        claimId = nextClaimId++;
        e.balance -= amount;

        if (amount <= e.guardianThreshold) {
            totalOpenBalances -= amount;
            _claims[claimId] = Claim({
                errandId: id,
                payee: msg.sender,
                amount: amount,
                invoiceRefHash: invoiceRefHash,
                status: ClaimStatus.Settled
            });
            emit ClaimSubmitted(claimId, id, msg.sender, amount, invoiceRefHash);
            emit ClaimSettled(claimId, msg.sender, amount);
            _safeTransfer(msg.sender, amount);
        } else {
            totalOpenBalances -= amount;
            totalPendingClaims += amount;
            e.pendingAmount += amount;
            _claims[claimId] = Claim({
                errandId: id,
                payee: msg.sender,
                amount: amount,
                invoiceRefHash: invoiceRefHash,
                status: ClaimStatus.Pending
            });
            emit ClaimSubmitted(claimId, id, msg.sender, amount, invoiceRefHash);
        }
    }

    /**
     * @notice Guardian approves a Pending claim above the guardianThreshold.
     */
    function approve(uint256 claimId) external nonReentrant notAgent {
        Claim storage c = _claims[claimId];
        if (c.status != ClaimStatus.Pending) revert ClaimNotPending();

        Errand storage e = _errands[c.errandId];
        if (e.closed) revert ErrandClosed();
        if (block.timestamp >= e.expiry) revert ErrandExpired();
        if (msg.sender != e.guardian) revert OnlyGuardian();
        if (!isAllowlistedPayee[c.errandId][c.payee]) revert PayeeNotAllowlisted();
        if (!payeeRegistry.isActivePayee(c.payee, e.payeeCategory)) {
            revert PayeeNotActive(c.payee);
        }

        c.status = ClaimStatus.Settled;
        e.pendingAmount -= c.amount;
        totalPendingClaims -= c.amount;

        emit ClaimSettled(claimId, c.payee, c.amount);
        _safeTransfer(c.payee, c.amount);
    }

    /**
     * @notice Guardian rejects a Pending claim and logs the reason.
     */
    function reject(uint256 claimId, bytes32 reasonCode) external nonReentrant notAgent {
        Claim storage c = _claims[claimId];
        if (c.status != ClaimStatus.Pending) revert ClaimNotPending();

        Errand storage e = _errands[c.errandId];
        if (e.closed) revert ErrandClosed();
        if (msg.sender != e.guardian) revert OnlyGuardian();

        c.status = ClaimStatus.Rejected;
        e.pendingAmount -= c.amount;
        totalPendingClaims -= c.amount;
        e.balance += c.amount;
        totalOpenBalances += c.amount;

        emit ClaimRefused(claimId, reasonCode);
    }

    /**
     * @notice Permissionless sweep after expiry returns all unspent funds to the sender.
     */
    function sweep(uint256 id) external nonReentrant {
        Errand storage e = _errands[id];
        if (e.sender == address(0)) revert ErrandNotFound();
        if (e.closed) revert ErrandClosed();
        if (block.timestamp < e.expiry) revert ErrandNotExpired();

        uint128 refund = e.balance + e.pendingAmount;
        totalOpenBalances -= e.balance;
        totalPendingClaims -= e.pendingAmount;
        e.balance = 0;
        e.pendingAmount = 0;
        e.closed = true;

        emit ErrandSwept(id, refund);
        if (refund > 0) {
            _safeTransfer(e.sender, refund);
        }
    }

    /**
     * @notice Early reclaim by sender, requiring both sender's ECDSA (msg.sender)
     *         and a valid one-time post-quantum WOTS+ signature over the reclaim digest.
     */
    function reclaimSealed(
        uint256 id,
        bytes calldata wotsProof
    ) external nonReentrant notAgent {
        Errand storage e = _errands[id];
        if (e.sender == address(0)) revert ErrandNotFound();
        if (msg.sender != e.sender) revert OnlySender();
        if (e.sealSpent) revert SealSpent();
        if (e.closed) revert ErrandClosed();

        bytes32 digest = reclaimDigest(id);
        if (!wotsVerifier.verify(digest, e.sealCommit, wotsProof)) {
            revert InvalidWotsSignature();
        }

        e.sealSpent = true;
        e.closed = true;

        uint128 refund = e.balance + e.pendingAmount;
        totalOpenBalances -= e.balance;
        totalPendingClaims -= e.pendingAmount;
        e.balance = 0;
        e.pendingAmount = 0;

        emit ErrandReclaimed(id, refund, true);
        if (refund > 0) {
            _safeTransfer(e.sender, refund);
        }
    }

    function reclaimDigest(uint256 id) public view returns (bytes32) {
        return keccak256(abi.encodePacked(id, "RECLAIM", block.chainid, address(this)));
    }

    function getErrand(uint256 id) external view returns (Errand memory) {
        return _errands[id];
    }

    function getClaim(uint256 claimId) external view returns (Claim memory) {
        return _claims[claimId];
    }

    function _createErrandRecord(ErrandParams calldata p) internal returns (uint256 id) {
        if (p.sender == address(0)) revert InvalidSender();
        if (address(agentPolicy) != address(0) && agentPolicy.isAgentKey(p.sender)) {
            revert AgentCannotMoveFunds();
        }
        if (p.amount == 0 || p.perClaimCap == 0 || p.perClaimCap > p.amount) {
            revert InvalidAmount();
        }
        if (p.guardianThreshold < p.perClaimCap && p.guardian == address(0)) {
            revert InvalidGuardian();
        }
        if (p.expiry <= block.timestamp) revert InvalidExpiry();
        if (p.sealCommit == bytes32(0)) revert InvalidSealCommit();
        if (p.payees.length == 0 || p.payees.length > 20) revert InvalidPayeeList();

        id = nextErrandId++;
        Errand storage e = _errands[id];
        e.sender = p.sender;
        e.guardian = p.guardian;
        e.purpose = p.purpose;
        e.payeeCategory = p.payeeCategory;
        e.balance = p.amount;
        e.perClaimCap = p.perClaimCap;
        e.guardianThreshold = p.guardianThreshold;
        e.expiry = p.expiry;
        e.sealCommit = p.sealCommit;
        e.copOverride = p.copOverride;

        for (uint256 i = 0; i < p.payees.length; ++i) {
            address payee = p.payees[i];
            if (!payeeRegistry.isActivePayee(payee, p.payeeCategory)) {
                revert PayeeNotActive(payee);
            }
            if (!isAllowlistedPayee[id][payee]) {
                isAllowlistedPayee[id][payee] = true;
                e.payees.push(payee);
            }
        }

        totalOpenBalances += p.amount;

        emit ErrandCreated(
            id,
            p.sender,
            p.purpose,
            p.amount,
            p.expiry,
            p.sealCommit,
            p.guardian,
            p.payeeCategory,
            p.perClaimCap,
            p.guardianThreshold,
            p.copOverride,
            e.payees
        );
    }

    function _safeTransfer(address to, uint256 amount) internal {
        bool ok = tUSD8.transfer(to, amount);
        if (!ok) revert TransferFailed();
    }
}
