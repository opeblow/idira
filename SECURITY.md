# Security Model & Threat Analysis

> **Disclaimer:** Idira is a testnet prototype targeting QDay Aevum Testnet (`44005`). `tUSD8` has no real-world value, and no third-party smart contract audit has been completed.

## Reporting a Vulnerability

Please do not report security vulnerabilities in public issues or pull requests. If
GitHub's private vulnerability reporting is enabled for this repository, use the Security
tab's **Report a vulnerability** option. Otherwise, use a private contact method listed on
the repository owner's GitHub profile. Include the affected component, impact, and steps
to reproduce where safe. Please avoid accessing, changing, or deleting data that is not
yours.

The maintainers will acknowledge a report and coordinate investigation and disclosure.
This project is a testnet prototype; do not submit real funds or sensitive production
data as part of a report.

## Enforced Smart Contract Invariants (`ErrandVault.sol`)

- **I-1 (Conservation):** `tUSD8.balanceOf(vault) == totalOpenBalances + totalPendingClaims`. Both `sweep()` and `reclaimSealed()` refund `errand.balance + errand.pendingAmount` in O(1) gas without loops, preventing griefing via pending claim spam.
- **I-2 (Purpose Integrity):** Every outbound `tUSD8` transfer goes exclusively to an `Active` payee in `PayeeRegistry` on the Errand's allowlist, or back to `errand.sender`.
- **I-3 (Caps & Thresholds):** Every settlement checks `amount <= perClaimCap`, and any claim with `amount > guardianThreshold` requires explicit `guardian` approval while the payee remains `Active`.
- **I-4 (One-Time Post-Quantum Seal):** `reclaimSealed()` requires `msg.sender == errand.sender` **and** a valid 2,176-byte `WOTS+` proof matching `sealCommit`. Once used, `sealSpent = true` and `closed = true` permanently.

## Threat Matrix

| Threat | Control | Layer | Test / Evidence |
| --- | --- | --- | --- |
| Fake bursar / payment redirection | Confirmation of Payee (`Match`/`Close`/`None`), on-chain `PayeeRegistry` + `isAllowlistedPayee` | API + Contract | `test_ERR2_ClaimUnderThresholdAutoSettlesAndRejectsFakeBursar` |
| Authorization sender hijacking | `createWithAuthorization` enforces `a.from == p.sender`, `a.to == vault`, `a.value == p.amount` | Contract | `test_ERR1_RevertOnAuthorizationSenderMismatch` |
| Relative / beneficiary diverts funds | Guardian can only `approve` or `reject` claims to registered payees; zero path pays guardian | Contract | `ErrandVaultInvariant.t.sol` (`invariant_I2_PurposeIntegrity`) |
| Compromised payee key | `PayeeRegistry.suspendPayee()` blocks both new claims and pending `approve()` calls | Registry + Vault | `test_PAY1_SuspendedPayeeCannotClaimOrBeApproved` |
| Prompt injection in uploaded bill | Gemini & local extractor strip/flag instructions; CoP + `PayeeRegistry` enforce final destination; human signs | API + Contract | `src/app/api/invoice/extract/route.ts` |
| Scoped agent overspend / theft | `AgentPolicy` enforces `x402BudgetCap` & `expiry`; `ErrandVault.notAgent` reverts any money call | Contract | `test_AGT1_DraftOnlyAgentPolicyCannotMoveFunds` |
| Relayer replay / double submit | EIP-3009 nonces on-chain + `relayer_nonces` DB idempotency | Token + API | `src/app/api/relay/route.ts` |
| Stranded funds if guardian ghosts | Permissionless `sweep(id)` refunds `balance + pendingAmount` in O(1) after `expiry` | Contract | `test_ERR4_PermissionlessSweepAfterExpiryAndNoDoubleSweep` |
| Quantum harvest-now-forge-later | Hybrid ECDSA (`msg.sender`) + one-time `WOTS+` signature (`keccak256`) for reclaim | `WotsVerifier` | `test_QS1_HybridReclaimSealedAndOneTimeEnforcement` |
| Malleable P-256 WebAuthn `s` value | Client normalizes `s <= N/2`; `OpenZeppelin P256.sol` rejects high-`s` and checks UP flag + replay nonce | Client + Account | `test_BEN1_PasskeyGuardianApprovesPendingClaim` |
| Session fixation / stolen bearer token persistence | SIWE one-time challenge, 256-bit opaque session token, token hash at rest, 12-hour expiry, revocation, HttpOnly/SameSite cookie, same-origin POST checks | Web + API | `src/lib/auth.ts`, `src/app/api/auth/*` |
| Cross-site request forgery | Strict same-site cookie plus exact configured-origin validation on auth, agent, and session-backed relay writes | API | `src/lib/auth.ts` |
| Script injection / clickjacking | Per-response CSP nonce, restrictive source list, frame denial, MIME sniffing and referrer headers | Web | `middleware.ts`, `next.config.ts` |

## Key Hygiene

- Private keys (`RELAYER_PRIVATE_KEY`, `ATTESTOR_PRIVATE_KEY`, `AGENT_SESSION_PRIVATE_KEY`) are read only from server-side environment variables and are never committed (`.gitignore` excludes `.env*`).
- Client `WOTS+` secrets are encrypted in-browser with AES-GCM (PBKDF2 SHA-256, 100k iterations) before storage or JSON recovery export.
- Session cookies are opaque, short-lived, HttpOnly, SameSite Strict, and Secure in production. Configure `APP_ORIGIN` and `DATABASE_URL` before enabling wallet sign-in.
