# Timeline

All times are UTC. **Confirmed** means recomputed by `verify.mjs` or `verify-eth.mjs`. **Report** means a public write-up that this repository did not independently establish. **Hypothesis** is marked as such.

| Time | Event | Status | Evidence |
|---|---|---|---|
| 5 Dec 2026 03:34 | Pull request [RaoFoundation/subtensor#3397](https://github.com/RaoFoundation/subtensor/pull/3397), “Post-quantum key migration”, opened | confirmed on GitHub | PR metadata |
| 9 Dec 2026 18:53:47 | Last update of the AI review sticky comment: verdict VULNERABLE, 3 high and 5 medium findings marked not addressed | confirmed on GitHub | [comment](https://github.com/RaoFoundation/subtensor/pull/3397#issuecomment-7520174561) |
| 9 Dec 2026 19:27:38 | PR #3397 merged | confirmed on GitHub | merge commit `2c5c7109cadbb1380303e6f870e5a01c26d7e495` |
| 15 Dec 2026 | RISC Zero advisory GHSA-2hwm-f3w3-mqh4: versions through 3.1.0 may accept forged receipts; fix 3.2.0 | confirmed as a published advisory; causal link to this incident is a hypothesis | [advisory](https://github.com/risc0/risc0/security/advisories/GHSA-2hwm-f3w3-mqh4) |
| 29 Dec 2026 19:21 | GitHub release tag `v604` | confirmed on GitHub | commit `c8bd005c7df37d4144a8d11881c51f6cfd2392d1` |
| 30 Dec 2026 02:00–12:00 | Five Tornado Cash 100 ETH withdrawals to `0x6A06…8580`, net 498.1725 ETH after fees | confirmed on Ethereum | [results/eth_flows.csv](results/eth_flows.csv) |
| 03:07:00 | Block 9,832,964: unsigned `migrateWithCommitment` binds `5G6XXKA1…Wztn` | confirmed | [results/migrations.csv](results/migrations.csv) |
| 03:07:12 | `5G6XXKA1…` reveals the PQ key and sends 0.999 TAO to `5GnZ9yNh…` | confirmed | block 9,832,965 |
| 03:59:48 | `5G6XXKA1…` sends 34,141.98880179 TAO to `5GnZ9yNh…`, signed ML-DSA-65 | confirmed | block 9,833,228 |
| 04:01:48 | `5GnZ9yNh…` sends 10,000 TAO to `5FZKKbgP…tN6JJ` | confirmed | block 9,833,238 |
| 04:05:12 and 04:06:36 | `5GnZ9yNh…` sends 1 TAO and 24,141.987503723 TAO to `5FyabsKf…` | confirmed | blocks 9,833,255 and 9,833,262 |
| 05:03:00 | Block 9,833,544: unsigned migration binds `5FS3tiGf…pvaU` | confirmed | migrations.csv |
| 05:03:12 | `5FS3tiGf…` sends 30,267.279536396 TAO to `5FyabsKf…` | confirmed | block 9,833,545 |
| 05:27:24 | Block 9,833,666: unsigned migration binds `5GYLM5xL…7iYC` | confirmed | migrations.csv |
| 05:29:48 | Block 9,833,678: unsigned migration binds `5GYrTnhR…VP7K` | confirmed | migrations.csv |
| 05:33:12 | `5GYrTnhR…` sends 25,253.026886386 TAO to `5FyabsKf…` | confirmed | block 9,833,695 |
| 05:49:36 | Block 9,833,777: unsigned migration binds `5H7Tdwq3…t73C` | confirmed | migrations.csv |
| 05:50:00 | `5H7Tdwq3…` sends 31,429.519155869 TAO to `5FyabsKf…` | confirmed | block 9,833,779 |
| 06:09:00 | Block 9,833,874: unsigned migration binds `5GUkyA37…gSj3` | confirmed | migrations.csv |
| 06:09:12 | `5GUkyA37…` sends 108,063.767426602 TAO to `5FyabsKf…` | confirmed | block 9,833,875 |
| 06:22:48 | Last observed block, 9,833,943, spec 604 | confirmed at the verification run | archive head |
| 06:40 | `0xBace…913A` ETH balance 7,871.339319984432504484 | confirmed | Ethereum block 26,741,387 |
| after 06:40 | Seller ETH balance 0; two addresses hold about 3,935.67 ETH each | confirmed at block 26,741,535 | eth-verification.md |
| 30 Dec 2026 | Runtime 607 source says it clears the six bindings | report / source only; not observed on the halted chain | [PR #3606](https://github.com/RaoFoundation/subtensor/pull/3606) |
| — | Proofs forged, or seeds leaked | hypothesis | not distinguished by this repository |
