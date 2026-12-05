// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/**
 * @title IOffRampPartner (RMP-1 Specification Only)
 * @notice P2 specification interface for licensed local-currency payout partners
 *         (e.g., tUSD8/USDC -> NGN bank settlement for verified payees).
 * @dev This is a specification interface only. No live fiat partner integration
 *      is implemented or claimed in this testnet build.
 */
interface IOffRampPartner {
    enum PayoutStatus {
        Pending,
        Processing,
        Settled,
        Failed,
        Refunded
    }

    struct Quote {
        bytes32 quoteId;
        address token;
        uint256 tokenAmount;
        string targetCurrency; // e.g. "NGN"
        uint256 fiatAmountMinor; // kobo
        uint64 expiresAt;
    }

    event PayoutRequested(
        bytes32 indexed payoutId,
        uint256 indexed errandId,
        address indexed payee,
        uint256 tokenAmount,
        string targetCurrency,
        bytes32 bankAccountHash
    );

    event PayoutSettled(
        bytes32 indexed payoutId,
        uint256 fiatAmountMinor,
        bytes32 partnerReferenceHash
    );

    function quote(
        address token,
        uint256 tokenAmount,
        string calldata targetCurrency
    ) external view returns (Quote memory);

    function requestPayout(
        uint256 errandId,
        bytes32 quoteId,
        bytes32 bankAccountHash
    ) external returns (bytes32 payoutId);

    function statusOf(bytes32 payoutId) external view returns (PayoutStatus);
}
