# Bittensor mainnet after block 9,833,943

**30 December 2026 · UTC**

My [original snapshot](../../results/runtime-deployment.json) ended at spec 604. Did the next observed state change take Bittensor straight to 607?

**Spec 606 appears in 140 consecutive block states.** The state at 9,834,082 reports 606, as does every state through 9,834,221. The next state reports 607. The stored runtime code changed at both boundaries.

| Spec | Inclusive block range examined | States | First timestamp in this sample | GitHub release time | Difference |
|---|---|---:|---:|---:|---:|
| 604 | 9,833,943–9,834,081 | 139 | 06:22:48 | — | — |
| [606](https://github.com/RaoFoundation/subtensor/releases/tag/v606) | 9,834,082–9,834,221 | 140 | 10:18:12 | 17:54:07 | 7:35:55 |
| [607](https://github.com/RaoFoundation/subtensor/releases/tag/v607) | 9,834,222–9,834,223 | 2 | 11:05:00 | 18:22:38 | 7:17:38 |

The sample starts inside 604 and ends inside 607. Each observation describes the state at the block hash after block execution. It does not identify which runtime executed each extrinsic in the upgrade block.

## What the timestamps establish

I use the block's `Timestamp.Now` and the GitHub release's `published_at`. The last column subtracts the former from the latter. [Subtensor PR #3606](https://github.com/RaoFoundation/subtensor/pull/3606) opened at 11:44:39 and [merged](https://github.com/RaoFoundation/subtensor/commit/91c0a68be700dfebb0b477b45028a508df4f0494) at 11:55:40. Its two commit IDs match the two release tags. Both releases appeared later.

These differences cannot establish when the code first became available for external review, when a particular observer saw a finalized block, or how long mitigation took.

## Code and dependencies

The BLAKE2b-256 digests of the stored `:code` bytes at both transitions match the values the maintainers list in PR #3606.

| Spec | Bytes | BLAKE2b-256 | Tagged Cargo.lock |
|---|---:|---|---|
| 606 | 2,629,828 | `0x42cd10f1975964debc23a6f4ab2c6fcd391667008f1666d35fbb16726bb672f1` | [risc0-zkvm 3.1.0](https://github.com/RaoFoundation/subtensor/blob/9f22150bc83258c8ee65bb67aeaf6db2f24f5f0c/Cargo.lock#L15735-L15736) |
| 607 | 2,629,850 | `0xb6434495131bfea122ee0ce11023128fddeda0a35a18b4a143563376e0fdfbce` | [risc0-zkvm 3.1.0](https://github.com/RaoFoundation/subtensor/blob/f28fe2cc5b6354987f56e90626a4657fb78a03fa/Cargo.lock#L15736-L15737) |

The maintainers report disabling proof-based post-quantum account migrations in 606 and keeping them disabled in 607. They also describe clearing six bindings. I treat those statements as attributed descriptions. This analysis checks runtime identity against published hashes. It does not test call reachability, check the six account states, rebuild Wasm from source, establish the cause of the incident, or measure losses. A lockfile alone cannot settle reachability.

## Reproduce

Run these commands from this directory with Python 3.11 or newer. The recorded run used CPython 3.12.16 on Linux with the standard library. The original Node.js replay retains its original scope. These checks run separately.

```sh
python3 -B verify.py
python3 -B -m unittest -v
```

The offline check validates [SHA256SUMS](SHA256SUMS), replays the [281 primary rows](states.csv) and [seven comparison rows and source metadata](evidence.json), and recomputes the intervals. The secondary rows use the CSV column order. The saved fields are extracts. Recomputing the raw code digests and reading the original lockfiles requires live access.

```sh
python3 -B verify.py --live
```

Live mode reads only public endpoints. It checks fresh observations against the committed fields without replacing the snapshot. A connection error, changed source format or disagreement stops verification. A failed request alone does not establish a historical discrepancy.

## Method and checks

1. Start at the hash of the original snapshot head. Include every height through the block immediately following the second upgrade. Query the [Bittensor archive](https://archive.chain.opentensor.ai) for block hashes, headers, runtime versions, code storage hashes and timestamps. Require the expected genesis, a reported finalized head beyond the sample, distinct block hashes, increasing timestamps and all 280 parent links.
2. Repeat at [Blockmachine](https://rpc.blockmachine.io) for the snapshot anchor and each upgrade height with its predecessor and successor. The seven rows match in all six fields. Both endpoints also returned identical code lengths and digests at the two upgrade heights. The RPC providers may share infrastructure. This check does not independently validate consensus or storage proofs.
3. Compare the derived transitions with each release description. Resolve each tag to its commit, compare the PR commit list, parse the full lockfiles as TOML and record SHA-256. Only the historical fields are compared across live runs. Collection times and current finalized heads can change.
4. The two complete archive reads covered the same 281 states. All rows agreed. The first read ran from 19:23:33 to 19:25:04 and the saved repeat from 19:25:23 to 19:27:19 UTC. An earlier request with a larger batch failed its response-count check. That partial attempt contributed no rows. The saved run has no missing heights or mismatched checks.
5. The 12 local tests include one replay and 11 negative controls. One control relabels every 606 observation as 607 in both copies. The verifier rejects that history. Altered copies serve only as tests.

[RPC reference](https://polkadot.js.org/docs/substrate/rpc/) · [Timestamp pallet](https://docs.rs/pallet-timestamp/latest/pallet_timestamp/) · [GitHub releases API](https://docs.github.com/en/rest/releases/releases) · [Cargo lockfiles](https://doc.rust-lang.org/cargo/guide/cargo-toml-vs-cargo-lock.html)

I used AI assistance for collection, implementation, calculations, tests and writing. The chain data and release records come from the public sources above.
