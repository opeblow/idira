<p align="center">
  <img src="docs/screenshots/idira-icon.png" width="88" height="88" alt="Idira favicon — a sealed envelope with a clay wax seal">
</p>

<h1 align="center">Idira — Money that knows why.</h1>

<p align="center"><em>Purpose-bound remittances sealed with a one-time post-quantum WOTS+ key on QDay Aevum Testnet (chain 44005).</em></p>

<p align="center">
  <a href="https://github.com/opeblow/idira/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/opeblow/idira/actions/workflows/ci.yml/badge.svg?branch=main"></a>
  <a href="https://nextjs.org"><img alt="Next.js 15" src="https://img.shields.io/badge/Next.js-15-000000?logo=nextdotjs&logoColor=white&style=flat-square"></a>
  <a href="https://react.dev"><img alt="React 19" src="https://img.shields.io/badge/React-19-149ECA?logo=react&logoColor=white&style=flat-square"></a>
  <a href="https://www.typescriptlang.org"><img alt="TypeScript 5.7" src="https://img.shields.io/badge/TypeScript-5.7-3178C6?logo=typescript&logoColor=white&style=flat-square"></a>
  <a href="#testing-and-verification"><img alt="Foundry — 17 tests passing" src="https://img.shields.io/badge/Foundry-17%20tests%20passing-2D2D2D?style=flat-square"></a>
  <a href="#testing-and-verification"><img alt="Vitest — 4 tests passing" src="https://img.shields.io/badge/Vitest-4%20tests%20passing-6E9F18?logo=vitest&logoColor=white&style=flat-square"></a>
  <a href="https://explorer-test.qday.info"><img alt="Aevum Testnet 44005" src="https://img.shields.io/badge/Aevum%20Testnet-44005-24533F?style=flat-square"></a>
  <a href="https://explorer-test.qday.info/address/0x456569838f1d43009A91ebA4263147Afd7233483"><img alt="tUSD8 EIP-3009" src="https://img.shields.io/badge/tUSD8-EIP--3009-456569?style=flat-square"></a>
  <a href="#architecture-and-stack-free-tier"><img alt="WOTS+ post-quantum" src="https://img.shields.io/badge/WOTS%2B-post--quantum-B9482A?style=flat-square"></a>
  <a href="#license"><img alt="License MIT" src="https://img.shields.io/badge/License-MIT-24533F?style=flat-square"></a>
</p>

Idira turns a diaspora remittance into a sealed **Errand**: an on-chain envelope of `tUSD8` on QDay Aevum Testnet (chain `44005`) that carries its declared purpose (school fees, clinic care, medication, rent), an explicit allowlist of verified institutional payees, release rules, an expiry sweep, and a one-time post-quantum `WOTS+` seal.

> **Honesty notice:** Testnet only. `tUSD8` (`0x456569838f1d43009A91ebA4263147Afd7233483`) has no monetary value. No third-party security audit has been performed. The payee registry attestor is a project-controlled testnet address, and the Naira off-ramp (`contracts/src/interfaces/IOffRampPartner.sol`) is a specification interface only.

## Table of Contents

- [Screenshots](#screenshots)
- [Local Run (3 Commands)](#local-run-3-commands)
- [Deploy Contracts (Aevum Testnet, Chain 44005)](#deploy-contracts-aevum-testnet-chain-44005)
- [Architecture and Stack (Free Tier)](#architecture-and-stack-free-tier)
- [File Structure](#file-structure)
- [Testing and Verification](#testing-and-verification)
- [Environment Variables](#environment-variables)
- [Security, Limits and Honesty](#security-limits-and-honesty)
- [Contributing and Project Policies](#contributing-and-project-policies)
- [License](#license)

## Screenshots

> Captured from the production build (`npm run build && npm run start`) at 1440 px. In this capture no testnet contracts were deployed yet, so the header badge reads **Aevum 44005 · Local Build** and data surfaces show their empty states. After [deploying and seeding](#deploy-contracts-aevum-testnet-chain-44005), the same pages render live envelopes and the badge flips to **Aevum 44005 · Live**.

### 1. Landing — “Money that knows why.”

![Idira landing page](docs/screenshots/01-landing.png)

The editorial hero (paper, ink, and a clay wax seal) states the product, shows the active chain, and routes to sealing an Errand, the beneficiary passkey view, the payee console, and the public ledger.

### 2. Errands — sender home

![Errands sender home](docs/screenshots/02-errands.png)

The sender’s stacked-envelope inbox: sync the on-chain logs, open an Errand, or start a new one. A deployment-status banner explains how to point the app at a live Aevum deployment, and the empty state invites the first seal.

### 3. New Errand — five-step seal

![New Errand flow](docs/screenshots/03-new-errand.png)

The sealing flow starts from a bill or invoice, verifies the payee with Confirmation of Payee, sets amount and per-claim cap, picks a guardian threshold, and reviews before an EIP-3009 `createWithAuthorization` is relayed. The purpose selector maps directly to the payee’s registry category.

### 4. Beneficiary — no wallet required

![Beneficiary passkey view](docs/screenshots/04-beneficiary.png)

The beneficiary sees the reserved envelope and approves high-value claims with Face ID / fingerprint through a passkey (ERC-4337 `PasskeyGuardianAccount`) — no seed phrase, extension, or gas.

### 5. Payee Console — institutional portal

![Payee console](docs/screenshots/05-payee-console.png)

Institutions claim funds against an invoice reference and reconcile history, with registry status, Confirmation of Payee (including the three-layer “fake bursar” simulation), and CSV export for back-office records.

### 6. Errand Agent — draft-only planner

![Errand Agent](docs/screenshots/06-errand-agent.png)

The native AI track (AGT-1) turns a plain-English request into a structured Errand draft and shows a human-readable diff. Agent keys are restricted to drafting and revert on-chain if used for money movement.

### 7. Errand Ledger — public metrics

![Errand ledger](docs/screenshots/07-errand-ledger.png)

A public, chain-derived view of indexed Errands and network metrics on Aevum 44005, giving judges and counterparties a single source of truth without trusting a server.

### 8. Proof of Errand — shareable receipt

![Proof of Errand receipt](docs/screenshots/08-proof-of-errand.png)

Every Errand has a public receipt at `/r/[id]` with purpose, payee, claims, and explorer links, plus a zero-API WhatsApp share. Until an Errand is indexed, the page explains what will appear.

### 9. Errand detail — sender controls

![Errand detail](docs/screenshots/09-errand-detail.png)

The sender’s per-Errand view renders claim history, guardian approvals, expiry `sweep`, and pre-expiry `reclaimSealed` (WOTS+ recovery proof). In this pre-deployment capture Errand #1 is not indexed yet, so the page shows its “not found on-chain” state.

## Local Run (3 Commands)

```bash
# 1. Configure environment (copy template and populate contract addresses / keys)
cp .env.example .env.local

# 2. Install dependencies and run Foundry + TypeScript test suites
#    (if contracts/lib is empty after a fresh clone:)
#    cd contracts && forge install foundry-rs/forge-std OpenZeppelin/openzeppelin-contracts --no-commit
npm install && cd contracts && forge test --no-match-contract Tusd8ForkTest -vv

# 3. Start the Next.js app (serverless API routes + UI)
npm run dev
```

Web checks (all must pass before submitting):

```bash
npm run typecheck && npm run lint && npm run test && npm run build
```

To run the live fork test against real `tUSD8` on Aevum Testnet:

```bash
cd contracts
forge test --match-contract Tusd8ForkTest --fork-url https://rpc-test.qday.info --insecure -vv
```

## Deploy Contracts (Aevum Testnet, Chain 44005)

Aevum uses `evm_version = "shanghai"` and requires **legacy (type-0)** transactions (`--legacy`).

> **No real money is required.** Claim free testnet **tQDAY** (gas) and **tUSD8** (test dollars) in the [QDay Discord](https://discord.gg/bYPhjmrSfK): verify, then run `/faucet <address>` in `#faucet` (1 tQDAY + 5 tUSD8; no mainnet balance needed). The web faucet at <https://faucet.qday.info/en> also works but may gate on Ethereum-mainnet holdings for anti-sybil — if it reports “not eligible”, use Discord. `1 tQDAY` covers hundreds of contract calls.

Foundry auto-loads `contracts/.env`, so place the funded testnet key there (never commit it):

```bash
cd contracts
# contracts/.env (git-ignored) — at minimum:
#   DEPLOYER_PRIVATE_KEY=0x...        (funded with tQDAY from the faucet)
#   ATTESTOR_ADDRESS=0x...            (optional; defaults to the deployer)
forge script script/Deploy.s.sol:DeployScript \
  --rpc-url https://rpc-test.qday.info \
  --legacy \
  --broadcast
```

Populate the printed addresses (`PayeeRegistry`, `WotsVerifier`, `AgentPolicy`, `ErrandVault`, `PasskeyGuardianFactory`) into `.env.local` (and Vercel project environment variables), along with the deploy block as `NEXT_PUBLIC_DEPLOYMENT_BLOCK`.

Then register the demo institutions, because funding an Errand requires every payee to be `Active`
in the registry with the matching category:

```bash
# contracts/.env also needs PAYEE_REGISTRY_ADDRESS=<printed PayeeRegistry address>
# Optional: PAYEE_SCHOOL_ADDRESS, PAYEE_CLINIC_ADDRESS, PAYEE_PHARMACY_ADDRESS,
#           PAYEE_LANDLORD_ADDRESS — point these at wallets you control for a live claim demo.
forge script script/Seed.s.sol:SeedScript \
  --rpc-url https://rpc-test.qday.info \
  --legacy \
  --broadcast
```

## Architecture and Stack (Free Tier)

- **Smart Contracts (`contracts/src/`):** Solidity `0.8.24` (`evm_version = "shanghai"`), Foundry, OpenZeppelin `v5.1.0`.
- **Web & Serverless API (`src/`):** Next.js App Router, TypeScript, `viem` + `wagmi`, Tailwind CSS (`Paper, Ink, and a Seal` design tokens).
- **Relayer (`/api/relay`):** Serverless route submitting EIP-3009 `createWithAuthorization`, permissionless `sweep`, and ERC-4337 `executeWithPasskey` as legacy type-0 transactions with idempotency keyed by authorization nonce.
- **Indexer (`/api/indexer`):** On-demand `eth_getLogs` scanner with Neon Postgres cache (`src/db/schema.ts`) and in-memory fallback when `DATABASE_URL` is unset.
- **Keeper (`/api/keeper/sweep`):** Permissionless expiry sweep callable by anyone or Vercel Cron (`vercel.json`).
- **Notifications:** Zero-API `https://wa.me/?text=...` deep links.
- **AI (P1):** Gemini API free tier (`GEMINI_API_KEY`) for Invoice Intelligence & Errand Agent, with a `$0` deterministic local fallback.
- **Favicon / brand mark:** `src/app/icon.svg` is the App Router metadata icon; `docs/screenshots/idira-icon.png` is the rasterized version used above.

## File Structure

Build and dependency folders (`node_modules/`, `.next/`, `contracts/lib/`, `contracts/out/`, `contracts/cache/`, `contracts/broadcast/`) are omitted.

```text
idira/
├── contracts/
│   ├── script/
│   │   ├── Deploy.s.sol
│   │   └── Seed.s.sol
│   ├── src/
│   │   ├── interfaces/
│   │   │   ├── IERC3009.sol
│   │   │   ├── IOffRampPartner.sol
│   │   │   ├── IPayeeRegistry.sol
│   │   │   └── IWotsVerifier.sol
│   │   ├── AgentPolicy.sol
│   │   ├── ErrandVault.sol
│   │   ├── PasskeyGuardianAccount.sol
│   │   ├── PasskeyGuardianFactory.sol
│   │   ├── PayeeRegistry.sol
│   │   └── WotsVerifier.sol
│   ├── test/
│   │   ├── helpers/
│   │   │   └── WotsTestHelper.sol
│   │   ├── mocks/
│   │   │   └── MockTUSD8.sol
│   │   ├── ErrandVault.t.sol
│   │   ├── ErrandVaultInvariant.t.sol
│   │   ├── PasskeyGuardian.t.sol
│   │   ├── Tusd8Fork.t.sol
│   │   └── WotsVerifier.t.sol
│   ├── .env.example
│   ├── foundry.toml
│   └── remappings.txt
├── .github/
│   └── workflows/
│       ├── ci.yml
│       └── codeql.yml
├── docs/
│   └── screenshots/
│       ├── 01-landing.png
│       ├── 02-errands.png
│       ├── 03-new-errand.png
│       ├── 04-beneficiary.png
│       ├── 05-payee-console.png
│       ├── 06-errand-agent.png
│       ├── 07-errand-ledger.png
│       ├── 08-proof-of-errand.png
│       ├── 09-errand-detail.png
│       └── idira-icon.png
├── src/
│   ├── app/
│   │   ├── agent/
│   │   │   └── page.tsx
│   │   ├── api/
│   │   │   ├── agent/draft/route.ts
│   │   │   ├── cop/verify/route.ts
│   │   │   ├── errands/[id]/route.ts
│   │   │   ├── errands/route.ts
│   │   │   ├── health/route.ts
│   │   │   ├── indexer/route.ts
│   │   │   ├── invoice/extract/route.ts
│   │   │   ├── keeper/sweep/route.ts
│   │   │   ├── og/[id]/route.tsx
│   │   │   └── relay/route.ts
│   │   ├── beneficiary/page.tsx
│   │   ├── errands/
│   │   │   ├── [id]/page.tsx
│   │   │   ├── new/page.tsx
│   │   │   └── page.tsx
│   │   ├── ledger/page.tsx
│   │   ├── payee/page.tsx
│   │   ├── r/[id]/page.tsx
│   │   ├── globals.css
│   │   ├── icon.svg
│   │   ├── layout.tsx
│   │   └── page.tsx
│   ├── components/
│   │   ├── EnvelopeHero.tsx
│   │   ├── Providers.tsx
│   │   ├── QuantumSeal.tsx
│   │   ├── ReceiptActions.tsx
│   │   └── SiteChrome.tsx
│   ├── db/
│   │   ├── index.ts
│   │   └── schema.ts
│   └── lib/
│       ├── __tests__/crypto-and-cop.test.ts
│       ├── abis.ts
│       ├── chain.ts
│       ├── cop.ts
│       ├── format.ts
│       ├── indexer.ts
│       ├── schemas.ts
│       ├── webauthn.ts
│       └── wots.ts
├── .env.example
├── .eslintrc.json
├── .gitignore
├── ARCHITECTURE.md
├── CODE_OF_CONDUCT.md
├── CONTRIBUTING.md
├── drizzle.config.ts
├── Idira PRD.pdf
├── JUDGING.md
├── LICENSE
├── next.config.ts
├── next-env.d.ts
├── NOTICE
├── package.json
├── package-lock.json
├── PRIVACY.md
├── postcss.config.mjs
├── README.md
├── SECURITY.md
├── tsconfig.json
├── vercel.json
└── vitest.config.ts
```

## Testing and Verification

| Suite | Command | Result |
| --- | --- | --- |
| Contract unit / fuzz | `forge test --no-match-contract Tusd8ForkTest` | **17 passed** — PasskeyGuardian (1), WotsVerifier (6), ErrandVault (9), invariants I-1..I-4 (1 suite, 64 runs / 2,048 calls, 0 reverts) |
| Live `tUSD8` fork | `forge test --match-contract Tusd8ForkTest --fork-url https://rpc-test.qday.info --insecure` | **1 passed** — EIP-3009 `TransferWithAuthorization`; `reclaimSealed` measured at **381,328 gas** |
| Web unit | `npm run test` | **4 passed** (`src/lib/__tests__/crypto-and-cop.test.ts`) |
| Types / lint | `npm run typecheck && npm run lint` | clean |
| Production build | `npm run build` | succeeds (App Router pages + serverless routes) |

## Environment Variables

Copy `.env.example` to `.env.local` for the web app. Foundry reads a separate, git-ignored `contracts/.env`.

| Variable | Used by | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_ERRAND_VAULT_ADDRESS` et al. | Next.js (client) | Deployed contract addresses; `areContractsDeployed()` gates live actions |
| `NEXT_PUBLIC_DEPLOYMENT_BLOCK` | Next.js / indexer | First block for `eth_getLogs` scanning |
| `AEVUM_RPC_URL` | server routes | Aevum Testnet RPC (`https://rpc-test.qday.info`) |
| `DATABASE_URL` | indexer | Neon Postgres cache; falls back to in-memory when unset |
| `RELAYER_PRIVATE_KEY` | `/api/relay` | Serverless relayer (testnet only; never expose to the client) |
| `ATTESTOR_PRIVATE_KEY` | payee registration | Attestor key for registry writes |
| `GEMINI_API_KEY` | AI routes | Optional Invoice Intelligence / Agent; deterministic fallback when unset |
| `X402_PAY_TO_ADDRESS`, `X402_FACILITATOR_URL` | `/api/cop/verify` | Optional x402 payment gate for the CoP oracle |
| `DEPLOYER_PRIVATE_KEY`, `ATTESTOR_ADDRESS`, `PAYEE_REGISTRY_ADDRESS`, `PAYEE_*_ADDRESS` | Foundry scripts | Deploy + seed only (`contracts/.env`) |

## Security, Limits and Honesty

- **Testnet only.** `tUSD8` has no monetary value; do not use with real funds.
- **No audit.** Contracts are unaudited; treat them as a hackathon prototype.
- **Threat model and known limitations:** see [`SECURITY.md`](SECURITY.md).
- **Third-party attributions:** see [`NOTICE`](NOTICE) (WOTS+ lineage, PBM/ERC-7291, P-256 verification).
- **Architecture rationale:** see [`ARCHITECTURE.md`](ARCHITECTURE.md); rubric mapping: [`JUDGING.md`](JUDGING.md).

## Contributing and Project Policies

- [Contributing guide](CONTRIBUTING.md)
- [Code of Conduct](CODE_OF_CONDUCT.md)
- [Privacy notice](PRIVACY.md)
- [Security vulnerability reporting](SECURITY.md#reporting-a-vulnerability)

## License

MIT — see [`LICENSE`](LICENSE). Copyright (c) 2026 Ope Bolatito / Idira Contributors.
