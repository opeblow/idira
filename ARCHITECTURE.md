# Idira Architecture

The Aevum blockchain (chain `44005`) is the sole source of truth for money. Off-chain serverless routes exist only to verify names, parse bills, relay gasless signatures, index events, and trigger permissionless sweeps—none of them can redirect or withdraw funds.

![Idira system architecture](docs/architecture.png)

## System Layers

```
+-------------------------------------------------------------------------+
| CLIENTS                                                                 |
|  - Sender Web App (/errands, /errands/new, /errands/[id])               |
|  - Beneficiary Passkey View (/beneficiary) — no wallet, WebAuthn P-256  |
|  - Payee Console (/payee) — claims, registry status, CSV export         |
|  - Errand Agent (/agent) — draft-only planner with plain-English diffs  |
|  - Public Receipt & Ledger (/r/[id], /ledger)                           |
+-----------------------------------+-------------------------------------+
                                    |
+-----------------------------------v-------------------------------------+
| SERVERLESS ROUTES (Vercel / Cloudflare, $0 stack)                       |
|  - /api/auth/*          SIWE challenge, session, and sign-out            |
|  - /api/invoice/extract  Vision/text extraction -> Zod JSON schema      |
|  - /api/cop/verify       Jaro-Winkler + token CoP (x402 402-capable)    |
|  - /api/relay            Idempotent EIP-3009 & Passkey legacy tx relayer|
|  - /api/indexer          On-demand eth_getLogs -> Neon Postgres cache   |
|  - /api/keeper/sweep     Permissionless expiry sweep + Vercel cron      |
|  - /api/agent/draft      Scoped draft planner (no money keys)           |
+-----------------------------------+-------------------------------------+
                                    |
+-----------------------------------v-------------------------------------+
| QDAY AEVUM TESTNET (Chain 44005 · evm_version = "shanghai" · type-0)    |
|  - ErrandVault.sol       createWithAuthorization, claim, approve,       |
|                          reject, sweep, reclaimSealed                   |
|  - PayeeRegistry.sol     category, attestationHash, Active / Suspended  |
|  - WotsVerifier.sol      WOTS+ (n=32, w=16, 67 chains, 2176B proof)     |
|  - AgentPolicy.sol       draftErrand()-only scoped keys + x402 budget   |
|  - PasskeyGuardianAccount.sol + PasskeyGuardianFactory.sol (ERC-4337)   |
|  - tUSD8                 0x456569838f1d43009A91ebA4263147Afd7233483     |
+-------------------------------------------------------------------------+
```

## Claim-to-Settlement Flow

1. **Seal:** Sender creates a one-time `WOTS+` keypair locally (`src/lib/wots.ts`), computes `sealCommit = keccak256(pubSeed || pk[0..66])`, and signs an EIP-3009 `ReceiveWithAuthorization` for `tUSD8` (`name: "tUSD8", version: "2"`). Its nonce is `ErrandVault.errandAuthNonce(params)`, a hash of every Errand setting, so the signature only funds those exact settings, and only the vault can redeem it.
2. **Verify & Lock:** `/api/relay` submits `ErrandVault.createWithAuthorization(p, a)` as a legacy type-0 tx. `ErrandVault` checks `a.from == p.sender`, `a.to == vault`, `a.value == p.amount`, and verifies every payee is `Active` in `PayeeRegistry`.
3. **Claim:** Payee calls `ErrandVault.claim(id, amount, invoiceRefHash)`.
   - If `amount <= guardianThreshold`, `ErrandVault` settles `tUSD8` directly to the payee in the same transaction.
   - If `amount > guardianThreshold`, funds move from `errand.balance` to `errand.pendingAmount` and wait for `guardian`.
4. **Guardian Decision:** Beneficiary approves via `PasskeyGuardianAccount.executeWithPasskey` (verifying WebAuthn `P-256` on-chain with `OpenZeppelin P256.sol`) or EOA `approve(claimId)`.
5. **Return:** After `expiry`, anyone can call `sweep(id)` (O(1) gas, returns `balance + pendingAmount` to `sender`). Before expiry, `sender` can call `reclaimSealed(id, wotsProof)` with both ECDSA (`msg.sender == sender`) and a valid 2,176-byte WOTS+ proof.

## Wallet Sessions and Cookies

The header signs an EIP-4361 SIWE message containing the configured origin, Aevum chain ID,
wallet address, five-minute expiry, and one-time server nonce. After verification, the
server sets a 12-hour opaque session in an HttpOnly, SameSite Strict cookie (Secure in
production). Only the token hash is stored in Postgres. Session cookies identify the app
user; they do not replace the wallet or passkey signatures required to move funds. Exact
Origin checks protect session-backed POST routes, and wallet-scoped API counters use HMAC
keys stored in Postgres.

## Deployment & Seeding (Foundry)

- `contracts/script/Deploy.s.sol` deploys `PayeeRegistry`, `WotsVerifier`, `AgentPolicy`, `ErrandVault`, and `PasskeyGuardianFactory` over legacy (type-0) transactions (`--legacy`).
- `contracts/script/Seed.s.sol` registers the demo institutions (school, clinic, pharmacy, landlord) with `PayeeRegistry.registerPayee`; funding an Errand requires each payee to be `Active` with the matching category.
- Foundry auto-loads `contracts/.env` (git-ignored, holds the deployer/attestor keys); the Next.js app reads `.env.local` for public contract addresses (`NEXT_PUBLIC_*`) and server secrets.
