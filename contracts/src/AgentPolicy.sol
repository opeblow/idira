// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/**
 * @title AgentPolicy
 * @notice Session-scoped permissions for the Errand Agent (AGT-1).
 *         An agent key can ONLY call draftErrand() and accrue x402 verification
 *         spend up to the owner's configured cap before expiry. It cannot move funds.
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

    mapping(address => Session) public sessions;
    mapping(address => bool) public isAgentKey;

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

    function registerSession(
        address agentKey,
        uint128 x402BudgetCap,
        uint64 expiry
    ) external {
        if (agentKey == address(0) || agentKey == msg.sender) revert InvalidAddress();
        if (expiry <= block.timestamp) revert InvalidExpiry();
        Session storage existing = sessions[agentKey];
        if (existing.owner != address(0) && existing.owner != msg.sender && !existing.revoked && existing.expiry > block.timestamp) {
            revert Unauthorized();
        }

        sessions[agentKey] = Session({
            owner: msg.sender,
            x402BudgetCap: x402BudgetCap,
            x402Spent: 0,
            expiry: expiry,
            revoked: false,
            draftCount: 0
        });
        isAgentKey[agentKey] = true;

        emit SessionRegistered(msg.sender, agentKey, x402BudgetCap, expiry);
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
