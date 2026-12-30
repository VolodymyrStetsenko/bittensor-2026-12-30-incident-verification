# Corrections and security reports

This repository is an independent on-chain forensic verification and dependency-risk review. It is not a protocol audit, and it does not publish exploit code.

## How to report a correction

If a figure, hash, block number, or citation in this repository does not match the cited chain or source record, open a GitHub issue on this repository.

Please include:

- the file and claim identifier, if one is listed in [docs/claims.md](docs/claims.md)
- the value currently published here
- the public endpoint, block, transaction, or source URL that supports the correction
- the command you ran, if you re-ran `npm run reproduce` or live mode

Do not include private keys, seed phrases, or unpublished personal data.

## What this repository does not handle

Reports about Bittensor protocol vulnerabilities, exchange operations, or fund recovery belong with the parties who operate those systems. This repository only records what can be recomputed from public data.

## Supported checks

The supported reproduction path is Node 24.24.0, `npm ci --ignore-scripts`, and `npm run reproduce`. Live mode is documented in the README.
