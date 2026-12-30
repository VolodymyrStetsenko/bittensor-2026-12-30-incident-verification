# Runtime deployment timeline

This note describes how `results/runtime-deployment.json` and `results/patch-adoption.json` are regenerated. It is a timing table. It is not a cause finding.

## On-chain first blocks

`scripts/runtime-deployment.mjs` finds the first block of each listed spec version.

1. Read the chain head with `chain_getHeader`. The pinned snapshot head is block 9,833,943.
2. For each spec `S` in the expectations file, binary-search the first block in `[searchLow, halt]` whose `state_getRuntimeVersion.specVersion` is at least `S`.
3. Confirm that the candidate block reports spec `S` and that the previous block reports a lower spec.
4. Record the block hash and `Timestamp::Now` for that first block, and again for the halt block.

`searchLow` is block 9,690,000, which reports spec 499. That is below every spec in the table.

Replay mode reads only the cached JSON-RPC responses under `data/bittensor/`. Each cache file is listed in `data/manifest.json` with its SHA-256. A cache miss fails the run.

Live mode sets `MODE=live` and re-queries `https://archive.chain.opentensor.ai`. Live mode does not rewrite the committed snapshot.

## GitHub releases and lockfiles

`scripts/patch-adoption.mjs` reads, for each tag `v502`, `v506`–`v509`, and `v600`–`v604`:

- the GitHub release record
- the git tag ref
- `Cargo.lock` at the release commit

Replay mode reads those files from `data/github/`. `data/github/releases/index.json` records the source URL and SHA-256 of each snapshot. A missing release record or a hash mismatch fails the run.

The script parses `risc0-zkvm` from the lockfile. It does not use a hardcoded line number. It then joins each release to the first on-chain block of the matching spec, when that block was found.

Live mode re-fetches the same public GitHub URLs.

## What the table does not show

GitHub publish time and the first on-chain block of a spec are different events. A `risc0-zkvm` 3.1.0 pin is a dependency fact. It is not proof that forged receipts were used.
