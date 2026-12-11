# Judging Rubric & Evidence Map

This file maps every Aevum Builder Challenge #1 rubric criterion directly to implemented contracts, tests, routes, and screens.

## 1. Innovation and Originality (20 pts)

- **Purpose-Bound Remittances (MAS PBM / ERC-7291 lineage):** `contracts/src/ErrandVault.sol` binds `tUSD8` to an explicit purpose hash, institutional category, allowlisted payees, per-claim cap, guardian threshold, and expiry.
- **Per-Envelope One-Time Post-Quantum Seal (`WOTS+`):** `contracts/src/WotsVerifier.sol` and `src/lib/wots.ts` implement 67-chain Winternitz one-time signatures (`n=32, w=16, 2176 bytes`). Measured on Shanghai EVM:
  - `WotsVerifier.verify`: **240,096 gas**
  - `ErrandVault.reclaimSealed` on live `tUSD8` fork: **271,477 gas**

## 2. User Experience and Presentation (15 pts)

- **Editorial "Paper, Ink, and a Seal" Design System:** Exact tokens in `src/app/globals.css` (`#F7F5EF` / `#0F100D` paper, `#121310` / `#F3F0E7` ink, `#B9482A` / `#E3846A` clay, `#24533F` / `#7DB89C` moss, `#D9D5C9` / `#2A2C27` rules). Zero purple gradients, zero glassmorphism, zero emoji icons.
- **Zero-Wallet Beneficiary View:** `src/app/beneficiary/page.tsx` + `contracts/src/PasskeyGuardianAccount.sol` allow Face ID / fingerprint approval with no seed phrase or wallet extension.
- **Send, Tracker & Receipt Surfaces:** `src/components/SendCard.tsx`, `src/components/QuantumSeal.tsx`, `src/app/errands/new/page.tsx`, `src/app/errands/[id]/page.tsx`, `src/app/r/[id]/page.tsx`.

## 3. Technical Quality and Integration (15 pts)

- **Foundry Unit, Fuzz & Invariant Tests:** `contracts/test/ErrandVault.t.sol`, `contracts/test/WotsVerifier.t.sol`, `contracts/test/PasskeyGuardian.t.sol`, `contracts/test/ErrandVaultInvariant.t.sol` (I-1..I-4 across 64 runs / 2,048 calls, 0 reverts).
- **Live `tUSD8` Fork Test:** `contracts/test/Tusd8Fork.t.sol` verifies EIP-3009 `ReceiveWithAuthorization` (`name = "tUSD8"`, `version = "2"`, `DOMAIN_SEPARATOR = 0x7838...8022`) against `0x456569838f1d43009A91ebA4263147Afd7233483` on Aevum Testnet (`44005`).
- **Deploy + Seed Scripts:** `contracts/script/Deploy.s.sol` deploys all five contracts; `contracts/script/Seed.s.sol` registers the demo institutions (school, clinic, pharmacy, landlord) so every `createWithAuthorization` payee is `Active` with the matching category.
- **Serverless Relayer, Indexer, Keeper & x402:** `src/app/api/relay/route.ts`, `src/app/api/indexer/route.ts`, `src/app/api/keeper/sweep/route.ts`, `src/app/api/cop/verify/route.ts`.

## 4. Real-World Utility (15 pts)

- Built around diaspora remittances for school fees, medication, clinic care, and rent, eliminating fund diversion ("wahala" chain), WhatsApp account-redirection fraud ("fake bursar"), and missing proof of payment.

## 5. Safety, Trust and Controls (15 pts)

- **On-chain Invariants I-1..I-4:** Conservation of funds, purpose integrity, cap/guardian enforcement, and one-time WOTS+ seal burn.
- **Confirmation of Payee (`COP-1`):** `src/lib/cop.ts` + `/api/cop/verify` detect exact vs. close typos (`"Greenfeild College Ltd"`) vs. unknown accounts and hash any typed override reason on-chain.
- **Draft-Only Agent (`AGT-1`):** `contracts/src/AgentPolicy.sol` + `ErrandVault.notAgent` modifier ensure agent keys revert on-chain if used to call money-movement functions.

## 6. Clear, Well-Structured Demo (10 pts)

- Includes the 3-layer "fake bursar" attack simulation directly in `src/app/payee/page.tsx` (CoP `None` -> API refusal -> `ErrandVault` `PayeeNotAllowlisted` revert) alongside the happy-path seal, claim, passkey approval, and Proof of Errand receipt (`/r/[id]`).

## 7. Documentation (10 pts)

- `README.md`, `ARCHITECTURE.md`, `JUDGING.md`, `SECURITY.md`, `NOTICE`, and `LICENSE`.
- Reproducible verification: `npm run typecheck && npm run lint && npm run test && npm run build`, plus `forge test --no-match-contract Tusd8ForkTest` (17 unit/fuzz tests + I-1..I-4 invariants) and `forge test --match-contract Tusd8ForkTest --fork-url https://rpc-test.qday.info --insecure -vv`.
