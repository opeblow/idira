// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/**
 * @title AgentPolicy
 * @notice Session-scoped permissions for the Errand Agent (AGT-1).
 *         An agent key can ONLY call draftErrand() and accrue x402 verification
 *         spend up to the owner's configured cap before expiry. It cannot move funds.
 * @dev Registration is two-step: the owner proposes a session, then the agent key
 *      accepts it from its own address. Only then is it flagged as an agent key, so
 *      nobody can flag someone else's address and lock it out of ErrandVault.
 *      The flag is permanent once accepted: a key that agreed to be draft-only stays
 *      draft-only, even after its session is revoked or expires.
 */
contract AgentPolicy {
    struct Session {
        address owner;
        uint128 x402BudgetCap;
        uint128 x402Spent;
        uint64 expiry;
        bool revoked;
        uint32 draftCount;
    }

    struct PendingSession {
        address owner;
        uint128 x402BudgetCap;
        uint64 expiry;
    }

    mapping(address => Session) public sessions;
    mapping(address => PendingSession) public pendingSessions;
    mapping(address => bool) public isAgentKey;

    event SessionProposed(
        address indexed owner,
        address indexed agentKey,
        uint128 x402BudgetCap,
        uint64 expiry
    );
    event SessionRegistered(
        address indexed owner,
        address indexed agentKey,
        uint128 x402BudgetCap,
        uint64 expiry
    );
    event SessionRevoked(address indexed owner, address indexed agentKey);
    event ErrandDrafted(
        address indexed owner,
        address indexed agentKey,
        bytes32 indexed draftHash,
        string purposeLabel,
        uint32 draftNumber
    );
    event X402SpendRecorded(
        address indexed owner,
        address indexed agentKey,
        uint128 amount,
        uint128 totalSpent
    );

    error InvalidAddress();
    error InvalidExpiry();
    error Unauthorized();
    error SessionInactive();
    error BudgetExceeded();
    error NoPendingSession();

    /**
     * @notice Step 1: the owner proposes a session for `agentKey`.
     *         Has no effect on `agentKey` until it calls acceptSession().
     */
    function registerSession(
        address agentKey,
        uint128 x402BudgetCap,
        uint64 expiry
    ) external {
        if (agentKey == address(0) || agentKey == msg.sender) revert InvalidAddress();
        if (expiry <= block.timestamp) revert InvalidExpiry();
        if (_isActiveForOtherOwner(agentKey, msg.sender)) revert Unauthorized();

        pendingSessions[agentKey] = PendingSession({
            owner: msg.sender,
            x402BudgetCap: x402BudgetCap,
            expiry: expiry
        });

        emit SessionProposed(msg.sender, agentKey, x402BudgetCap, expiry);
    }

    /**
     * @notice Step 2: the agent key accepts the session proposed by `owner`.
     * @dev `owner` must match the pending proposal so a later proposal from someone
     *      else cannot be accepted by mistake.
     */
    function acceptSession(address owner) external {
        PendingSession memory p = pendingSessions[msg.sender];
        if (p.owner == address(0) || p.owner != owner) revert NoPendingSession();
        if (p.expiry <= block.timestamp) revert InvalidExpiry();
        if (_isActiveForOtherOwner(msg.sender, p.owner)) revert Unauthorized();

        delete pendingSessions[msg.sender];
        sessions[msg.sender] = Session({
            owner: p.owner,
            x402BudgetCap: p.x402BudgetCap,
            x402Spent: 0,
            expiry: p.expiry,
            revoked: false,
            draftCount: 0
        });
        isAgentKey[msg.sender] = true;

        emit SessionRegistered(p.owner, msg.sender, p.x402BudgetCap, p.expiry);
    }

    function _isActiveForOtherOwner(address agentKey, address owner) internal view returns (bool) {
        Session storage existing = sessions[agentKey];
        return
            existing.owner != address(0) &&
            existing.owner != owner &&
            !existing.revoked &&
            existing.expiry > block.timestamp;
    }

    function revokeSession(address agentKey) external {
        Session storage s = sessions[agentKey];
        if (s.owner != msg.sender) revert Unauthorized();
        s.revoked = true;
        emit SessionRevoked(msg.sender, agentKey);
    }

    function draftErrand(
        bytes32 draftHash,
        string calldata purposeLabel
    ) external returns (uint32) {
        Session storage s = sessions[msg.sender];
        if (s.owner == address(0) || s.revoked || block.timestamp >= s.expiry) {
            revert SessionInactive();
        }
        s.draftCount += 1;
        emit ErrandDrafted(s.owner, msg.sender, draftHash, purposeLabel, s.draftCount);
        return s.draftCount;
    }

    function recordX402Spend(address agentKey, uint128 amount) external {
        Session storage s = sessions[agentKey];
        if (s.owner == address(0) || s.revoked || block.timestamp >= s.expiry) {
            revert SessionInactive();
        }
        if (msg.sender != agentKey && msg.sender != s.owner) revert Unauthorized();
        uint128 nextSpent = s.x402Spent + amount;
        if (nextSpent > s.x402BudgetCap) revert BudgetExceeded();
        s.x402Spent = nextSpent;
        emit X402SpendRecorded(s.owner, agentKey, amount, nextSpent);
    }
}
