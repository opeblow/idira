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
  <a href="#architecture-and-stack"><img alt="WOTS+ post-quantum" src="https://img.shields.io/badge/WOTS%2B-post--quantum-B9482A?style=flat-square"></a>
  <a href="#license"><img alt="License MIT" src="https://img.shields.io/badge/License-MIT-24533F?style=flat-square"></a>
</p>

Idira is an open-source prototype for **purpose-bound remittances**. It turns a transfer into a sealed **Errand**: an on-chain envelope of test `tUSD8` on QDay Aevum Testnet (chain `44005`), with a declared purpose, an allowlist of verified institutional payees, claim rules, an expiry return, and a one-time post-quantum `WOTS+` recovery seal.

> **Prototype notice:** Testnet only. `tUSD8` (`0x456569838f1d43009A91ebA4263147Afd7233483`) has no monetary value. The contracts have not received a third-party security audit. The payee registry attestor is project-controlled, and the Naira off-ramp (`contracts/src/interfaces/IOffRampPartner.sol`) is a specification only.

## Table of Contents

- [Why Idira](#why-idira)
  - [The problem](#the-problem)
  - [The approach](#the-approach)
  - [Design principles](#design-principles)
- [How an Errand Works](#how-an-errand-works)
- [Product Surfaces](#product-surfaces)
- [Screenshots](#screenshots)
  - [Landing](#landing)
  - [Sender inbox](#sender-inbox)
  - [New Errand](#new-errand)
  - [Beneficiary passkey view](#beneficiary-passkey-view)
  - [Payee Console](#payee-console)
  - [Errand Agent](#errand-agent)
  - [Errand Ledger](#errand-ledger)
  - [Proof of Errand](#proof-of-errand)
  - [Errand detail](#errand-detail)
- [Quickstart](#quickstart)
  - [Prerequisites](#prerequisites)
  - [Local development](#local-development)
  - [Checks](#checks)
- [Deploying the contracts](#deploying-the-contracts)
- [Architecture and Stack](#architecture-and-stack)
  - [Architecture diagram](#architecture-diagram)
  - [Technology stack](#technology-stack)
  - [Trust boundaries](#trust-boundaries)
- [Project Structure](#project-structure)
- [Testing and Verification](#testing-and-verification)
- [Configuration](#configuration)
- [Security, Privacy, and Limitations](#security-privacy-and-limitations)
- [Contributing and Community Policies](#contributing-and-community-policies)
- [License](#license)

## Why Idira

### The problem

A conventional money transfer carries value, but usually does not carry enforceable
instructions about what that money is for, which institution may receive it, or what
happens to the remainder. For families sending money across borders, that can make an
important payment difficult to verify and hard to keep aligned with its original purpose.

### The approach

Idira explores a programmable alternative: reserve test tokens in an **Errand** for a
specific purpose—such as school fees, clinic care, medication, or rent. The Errand names
permitted payees, limits claim sizes, can require a beneficiary's approval, and returns
unspent funds after expiry. Its rules are enforced by the smart contract rather than by a
database or an AI model.

This is a testnet demonstration of those mechanics, not a live remittance product. It does
not move fiat currency, guarantee that a listed institution is legitimate, or replace a
sender's judgment.

### Design principles

- **Purpose is explicit:** each Errand records its category and permitted payees.
- **People remain in control:** a beneficiary can approve or reject claims above the
  configured threshold; the agent can draft, but cannot move money.
- **Rules are verifiable:** contract state and settlement history can be checked on the
  public testnet.
- **Recovery is considered:** expired funds can be swept back, with an additional
  one-time `WOTS+` proof for early sender recovery.
- **Limitations are visible:** this is unaudited testnet software; no real value is
  represented.

## How an Errand Works

1. **Set the intent.** The sender chooses a purpose, payee allowlist, amount, per-claim
   cap, guardian threshold, and expiry.
2. **Check the payee.** Confirmation of Payee compares the entered institution with the
   registry. The sender reviews the result before proceeding.
3. **Seal and fund.** The browser creates the one-time `WOTS+` recovery material and the
   sender signs an EIP-3009 authorization. The relayer submits it; `ErrandVault` verifies
   the authorization and the registered payees before locking test tokens.
4. **Claim with the right level of oversight.** A verified payee claims against an invoice
   reference. Claims at or below the threshold settle directly; larger claims wait for the
   beneficiary's approval, including through a passkey.
5. **Settle or return.** The payee receives approved funds. After expiry, anyone can sweep
   the remaining balance back to the sender; the sender can request early recovery with
   both their account signature and the one-time `WOTS+` proof.

The optional Errand Agent only proposes drafts for human review. It cannot authorize a
claim, fund an Errand, or release money.

## Product Surfaces

| Surface | Who it serves | What it does |
| --- | --- | --- |
| Sender workspace | Sender | Creates, funds, monitors, and recovers Errands. |
| Beneficiary view | Beneficiary / guardian | Reviews Errands and approves or rejects claims using a passkey for eligible flows. |
| Payee Console | Registered institution | Checks registry status, submits claims, and reviews claim history. |
| Errand Agent | Sender | Converts a prompt into a draft and a readable change summary; never executes money movement. |
| Public ledger and receipt | Anyone | Shows indexed activity and shareable, chain-linked Errand receipts. |

## Screenshots

> Captured from the production build (`npm run build && npm run start`) at 1440 px. In this capture no testnet contracts were deployed yet, so the header badge reads **Aevum 44005 · Local Build** and data surfaces show their empty states. After [deploying and seeding](#deploying-the-contracts), the same pages render live envelopes and the badge flips to **Aevum 44005 · Live**.

### Landing

![Idira landing page](docs/screenshots/01-landing.png)

The editorial hero (paper, ink, and a clay wax seal) states the product, shows the active chain, and routes to sealing an Errand, the beneficiary passkey view, the payee console, and the public ledger.

### Sender inbox

![Errands sender home](docs/screenshots/02-errands.png)

The sender’s stacked-envelope inbox: sync the on-chain logs, open an Errand, or start a new one. A deployment-status banner explains how to point the app at a live Aevum deployment, and the empty state invites the first seal.

### New Errand

![New Errand flow](docs/screenshots/03-new-errand.png)

The sealing flow starts from a bill or invoice, verifies the payee with Confirmation of Payee, sets amount and per-claim cap, picks a guardian threshold, and reviews before an EIP-3009 `createWithAuthorization` is relayed. The purpose selector maps directly to the payee’s registry category.

### Beneficiary passkey view

![Beneficiary passkey view](docs/screenshots/04-beneficiary.png)

The beneficiary sees the reserved envelope and approves high-value claims with Face ID / fingerprint through a passkey (ERC-4337 `PasskeyGuardianAccount`) — no seed phrase, extension, or gas.

### Payee Console

![Payee console](docs/screenshots/05-payee-console.png)

Institutions claim funds against an invoice reference and reconcile history, with registry status, Confirmation of Payee (including the three-layer “fake bursar” simulation), and CSV export for back-office records.

### Errand Agent

![Errand Agent](docs/screenshots/06-errand-agent.png)

The native AI track (AGT-1) turns a plain-English request into a structured Errand draft and shows a human-readable diff. Agent keys are restricted to drafting and revert on-chain if used for money movement.

### Errand Ledger

![Errand ledger](docs/screenshots/07-errand-ledger.png)

A public, chain-derived view of indexed Errands and network metrics on Aevum 44005, giving judges and counterparties a single source of truth without trusting a server.

### Proof of Errand

![Proof of Errand receipt](docs/screenshots/08-proof-of-errand.png)

Every Errand has a public receipt at `/r/[id]` with purpose, payee, claims, and explorer links, plus a zero-API WhatsApp share. Until an Errand is indexed, the page explains what will appear.

### Errand detail

![Errand detail](docs/screenshots/09-errand-detail.png)

The sender’s per-Errand view renders claim history, guardian approvals, expiry `sweep`, and pre-expiry `reclaimSealed` (WOTS+ recovery proof). In this pre-deployment capture Errand #1 is not indexed yet, so the page shows its “not found on-chain” state.

## Quickstart

### Prerequisites

- Node.js 20 or newer and npm.
- Foundry (`forge`) for contract tests.
- No wallet, API key, or deployed contract is required to run the local web UI. Live
  transactions require a testnet wallet and deployed testnet contracts.

### Local development

```bash
# Install JavaScript dependencies and prepare local configuration.
npm ci
cp .env.example .env.local

# Install the pinned Solidity dependencies and run local contract tests.
cd contracts
forge install foundry-rs/forge-std@v1.9.6 --no-git
forge install OpenZeppelin/openzeppelin-contracts@v5.1.0 --no-git
forge test --no-match-contract Tusd8ForkTest -vv

# Start the web app from the repository root.
cd ..
npm run dev
```

### Checks

```bash
npm run typecheck && npm run lint && npm run test && npm run build
```

The local contract suite skips the live-token fork test. To run that test against the
deployed `tUSD8` on Aevum Testnet:

```bash
cd contracts
forge test --match-contract Tusd8ForkTest --fork-url https://rpc-test.qday.info --insecure -vv
```

## Deploying the contracts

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

For a live end-to-end claim demo, set at least the payee address for the category you plan to
show to a wallet you control. The default `0x1111…` addresses are placeholders with no usable
signing keys, so they can demonstrate registry matching but cannot submit claims. Use a different
controlled wallet for each category you want to demonstrate, and fund each claiming wallet with
testnet tQDAY for transaction gas.

```bash
# contracts/.env also needs PAYEE_REGISTRY_ADDRESS=<printed PayeeRegistry address>
# Set the PAYEE_*_ADDRESS values to wallets you control for a live claim demo.
forge script script/Seed.s.sol:SeedScript \
  --rpc-url https://rpc-test.qday.info \
  --legacy \
  --broadcast
```

After deploying and seeding, set the five contract addresses and `NEXT_PUBLIC_DEPLOYMENT_BLOCK`
in the root `.env.local` and the hosting project's public environment. Configure
`RELAYER_PRIVATE_KEY` as a server-only testnet secret for relayed sender and passkey actions.
The deployment is configured when `GET /api/health` reports `deployed: true`, an empty
`missingContractAddresses` list, and `relayerConfigured: true`.

## Architecture and Stack

### Architecture diagram

![Idira system architecture: clients, serverless routes, optional services, and Aevum contracts](docs/architecture.png)

<p align="center"><a href="docs/architecture.png">Open the full-size architecture diagram</a> · <a href="ARCHITECTURE.md">Read the architecture notes and transaction flow</a></p>

### Technology stack

| Layer | Technologies | Responsibility |
| --- | --- | --- |
| Web client | Next.js 15 App Router, React 19, TypeScript 5.7, Tailwind CSS | Sender, beneficiary, payee, agent, ledger, and receipt experiences. |
| Wallet and cryptography | `viem`, `wagmi`, SIWE, WebAuthn P-256, client-side WOTS+ | Wallet sessions, typed authorization, passkey proof, and one-time recovery material. |
| API | Next.js route handlers, Zod, HttpOnly sessions, database-backed rate limits | Confirmation of Payee, invoice extraction, relaying, indexing, keeper, and draft-only agent routes. |
| Smart contracts | Solidity 0.8.24, Foundry, OpenZeppelin 5.1.0 | Enforce payee, claim, guardian, expiry, and recovery rules on Aevum Testnet. |
| Data and operations | Aevum JSON-RPC, Neon Postgres, Drizzle, Vercel Cron | Persist wallet sessions, rate limits, chain indexes, and trigger permissionless expiry sweeps. |
| Optional AI | Google Gemini API, deterministic local fallback | Extract invoice fields or propose a human-reviewed Errand draft. |

### Trust boundaries

- **The chain is the authority for funds and rules.** API services relay signed requests,
  index public events, or call permissionless functions; contract checks decide whether a
  transfer is valid.
- **The browser owns user approvals and recovery material.** WOTS+ recovery data is
  encrypted before local storage. Never reuse a recovery secret or expose it in a prompt,
  log, or support request.
- **Optional services receive only the data sent to them.** When configured, Gemini
  processes submitted invoice or agent input; the RPC, database, hosting, wallet, and
  payment providers have their own operational and privacy policies.
- **The public chain is not private storage.** Addresses, transaction inputs, and
  contract events are publicly observable and cannot be erased.

## Project Structure

The tree below highlights the main source, test, documentation, and configuration files.
Generated output and installed dependencies (`node_modules/`, `.next/`, `contracts/lib/`,
`contracts/out/`, `contracts/cache/`, `contracts/broadcast/`) are omitted.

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
│   ├── architecture.png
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

## Configuration

Copy `.env.example` to `.env.local` for the web app. Foundry reads a separate, git-ignored `contracts/.env`.

| Variable | Used by | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_ERRAND_VAULT_ADDRESS` et al. | Next.js (client) | Deployed contract addresses; `areContractsDeployed()` gates live actions |
| `NEXT_PUBLIC_DEPLOYMENT_BLOCK` | Next.js / indexer | First block for `eth_getLogs` scanning |
| `AEVUM_RPC_URL` | server routes | Aevum Testnet RPC (`https://rpc-test.qday.info`) |
| `DATABASE_URL` | sessions / API / indexer | Required Neon Postgres for wallet sessions, rate limits, and durable indexing |
| `APP_ORIGIN` | wallet authentication | Exact public origin used to bind SIWE messages; required in production |
| `RATE_LIMIT_SECRET` | API routes | Optional HMAC key for pseudonymous rate-limit identifiers; defaults to the server-side database URL |
| `RELAYER_PRIVATE_KEY` | `/api/relay` | Serverless relayer (testnet only; never expose to the client) |
| `CRON_SECRET` | `/api/keeper/sweep` | Required bearer secret for the automated sweep endpoint |
| `ATTESTOR_PRIVATE_KEY` | payee registration | Attestor key for registry writes |
| `GEMINI_API_KEY` | AI routes | Optional Invoice Intelligence / Agent; deterministic fallback when unset |
| `X402_PAY_TO_ADDRESS`, `X402_FACILITATOR_URL` | `/api/cop/verify` | Optional x402 payment gate for the CoP oracle |
| `DEPLOYER_PRIVATE_KEY`, `ATTESTOR_ADDRESS`, `PAYEE_REGISTRY_ADDRESS`, `PAYEE_*_ADDRESS` | Foundry scripts | Deploy + seed only (`contracts/.env`) |

## Security, Privacy, and Limitations

- **Testnet only.** `tUSD8` has no monetary value; do not use with real funds.
- **No audit.** Contracts are unaudited; treat them as a hackathon prototype.
- **Threat model and known limitations:** see [`SECURITY.md`](SECURITY.md).
- **Data handling:** see [`PRIVACY.md`](PRIVACY.md), including browser storage and optional third-party services.
- **Third-party attributions:** see [`NOTICE`](NOTICE) (WOTS+ lineage, PBM/ERC-7291, P-256 verification).
- **Architecture rationale:** see [`ARCHITECTURE.md`](ARCHITECTURE.md); rubric mapping: [`JUDGING.md`](JUDGING.md).

## Contributing and Community Policies

- [Contributing guide](CONTRIBUTING.md)
- [Code of Conduct](CODE_OF_CONDUCT.md)
- [Privacy notice](PRIVACY.md)
- [Security vulnerability reporting](SECURITY.md#reporting-a-vulnerability)

## License

MIT — see [`LICENSE`](LICENSE). Copyright (c) 2026 Ope Bolatito / Idira Contributors.
