# Contributing

Thanks for your interest in improving Idira. Contributions should preserve the project's
testnet-only scope and its purpose-bound payment safeguards.

## Before you start

- Read the [README](README.md) and [security model](SECURITY.md).
- For substantial changes, open an issue first to agree on the approach.
- Do not include private keys, `.env` files, real payment details, or other sensitive data.
- Keep changes focused and include tests for changed behavior.

## Development setup

Requirements: Node.js 20+, npm, and Foundry.

```bash
npm ci
npm run typecheck
npm run lint
npm run test
npm run build

cd contracts
forge install foundry-rs/forge-std@v1.9.6 --no-git
forge install OpenZeppelin/openzeppelin-contracts@v5.1.0 --no-git
forge test --no-match-contract Tusd8ForkTest
```

The fork test is optional and requires network access to Aevum Testnet:

```bash
cd contracts
forge test --match-contract Tusd8ForkTest --fork-url https://rpc-test.qday.info --insecure
```

Never put a funded or production key in a pull request, test fixture, or committed
environment file.

## Pull requests

1. Use a short, descriptive branch and commit messages.
2. Explain the problem and the solution, and link any relevant issue.
3. Call out contract, API, database, and user-visible changes, including any migration or
   deployment steps.
4. Run the relevant checks above and include their results in the pull request.
5. Update documentation when setup, behavior, or security assumptions change.

Changes to smart contracts must include tests for relevant authorization, value-flow,
expiry, and failure cases. Do not describe a change as audited or production-ready without
independent evidence.

By participating, you agree to follow the [Code of Conduct](CODE_OF_CONDUCT.md).
