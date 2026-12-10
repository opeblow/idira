# Privacy notice

This notice describes data handled by the Idira demonstration application and repository.
Idira currently targets QDay Aevum Testnet (chain `44005`) only. It is not a financial
service, and test tokens have no monetary value.

## Information the application handles

- **Wallet and on-chain activity:** connecting a wallet exposes its public address to the
  browser application. If you choose to submit a transaction, its contents and sender
  address become public and permanent on the testnet.
- **Wallet sign-in:** SIWE challenges are stored for at most five minutes and marked used
  after verification. A random 12-hour session token is sent in an HttpOnly cookie; only
  its SHA-256 hash, wallet address, chain ID, and expiry are stored in Postgres. Sign-out
  revokes the server-side session. HMAC-hashed rate-limit identifiers are also stored;
  raw client IP addresses are not stored by this feature.
- **Errand and claim data:** the application reads public contract events and may index
  Errands, payees, claims, transaction hashes, and related status data in a configured
  Postgres database. The in-memory fallback supports local read-only/demo behavior only;
  wallet sign-in, abuse controls, and durable production indexing require Postgres. Invoice
  references may be stored in hashed form on-chain; the database index can also contain a
  plain invoice reference when supplied by a payee.
- **Local browser storage:** the application stores the theme preference, guardian
  credential metadata, and encrypted WOTS+ recovery data in browser local storage.
  WebAuthn private keys are managed by the browser or device authenticator. Clearing
  browser storage removes locally saved application data; it does not remove blockchain
  records.
- **Invoice and agent input:** invoice text or an uploaded document, and prompts submitted
  to the Errand Agent, are processed by the application server. If `GEMINI_API_KEY` is
  configured, relevant input is sent to Google's Gemini API for extraction or drafting.
  Without that key, the application uses local deterministic processing. Do not upload
  documents containing information you do not want processed by the configured provider.
- **Optional payment verification:** if x402 verification is configured, the relevant
  verification request is sent to the configured facilitator.

## Cookies, analytics, and service providers

The application sets one essential sign-in cookie and does not currently implement
first-party analytics or advertising trackers. It also uses browser local storage for the
features described above. Wallet
connectors, the configured RPC endpoint, database host, AI provider, payment facilitator,
and deployment host may process data as part of their services under their own privacy
notices and retention practices.

## Retention and choices

Public blockchain data cannot be changed or deleted by Idira. Database-backed index and
draft records may remain in the configured database until its operator removes them.
Browser-local information can be removed using the browser's site-data controls. Avoid
submitting personal or confidential information in public transactions, invoices, or
prompts.

Operators deploying their own instance are responsible for documenting their specific
hosting, database, RPC, AI, and payment-provider configuration and responding to requests
about data they control.

## Changes and contact

This notice may be updated when application behavior or integrations change. For privacy
questions about this repository, contact the maintainers using a private contact method
listed on the repository owner's GitHub profile. Do not post personal data in a public
issue.
