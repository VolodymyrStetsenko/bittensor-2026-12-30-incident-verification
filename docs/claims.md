# Claim-to-evidence matrix

Confidence levels:

- **verified on-chain**: recomputed from the snapshot by `verify.mjs`, `verify-eth.mjs`, or `scripts/runtime-deployment.mjs`
- **verified from source**: read from a cited GitHub file at a named commit
- **corroborated by third party**: stated by an outside report and not independently established here
- **unverified**: not established by this repository

| ID | Claim | Confidence | Evidence | Test |
|---|---|---|---|---|
| C-01 | Scan of blocks 9,832,900–9,833,943 is complete, 1,044 blocks, parentHash links hold, spec 604 throughout | verified on-chain | `verify.mjs` checks after the scan; `results/verification.md` | `tests/replay.test.mjs` |
| C-02 | Six unsigned `migrateWithCommitment` calls, listed in `expectations/incident.json` | verified on-chain | `results/migrations.csv`; binding events matched by block, extrinsic index, and account | replay test; missing-event control |
| C-03 | All six commitments are ML-DSA-65 `0x6d02bcd2e91844ba383cf7cead4b44d3d5764f2648b1f4a72354711b1cbbfb72` | verified on-chain | migrations.csv | replay test |
| C-04 | Each proof is 223,298 bytes; the six SHA-256 values differ | verified on-chain | migrations.csv | replay test |
| C-05 | Four free-balance transfers to `5FyabsKf…` sum to 195,013.593005253 TAO | verified on-chain | `results/flows.csv`; pinned rao `195013593005253` | replay test; altered-amount control |
| C-06 | Two free-balance transfers to `5GnZ9yNh…` sum to 34,142.98780179 TAO | verified on-chain | flows.csv; pinned rao `34142987801790` | replay test |
| C-07 | Combined bound-account free-balance outflow is 229,156.580807043 TAO | verified on-chain | sum of C-05 and C-06 | `tests/money.test.mjs` |
| C-08 | At block 9,833,943, `5FyabsKf…` free balance is 69,161.295750508 TAO | verified on-chain | `results/end-state.csv` | replay test |
| C-09 | `5GYLM5xL…` had no free-balance outflow and held 20,370.586848301 root stake, netuid 0 | verified on-chain | end-state.csv; stake rows | stake-drop control |
| C-10 | Five later outflows used an ML-DSA-65 signature; revealed public keys match in full | verified on-chain | flows.csv signature fields; end-state public keys | replay test |
| C-11 | Public head at the snapshot was block 9,833,943 at 06:22:48 UTC | verified on-chain | verification.md | replay test |
| C-12 | Tag `v604` commit `c8bd005c7df37d4144a8d11881c51f6cfd2392d1` pins `risc0-zkvm` 3.1.0 | verified from source | `data/github/releases/Cargo.lock.v604` | `tests/patch-adoption.test.mjs` |
| C-13 | Releases v507–v604 were published after advisory time 2026-12-15T23:06:17Z and still pin 3.1.0 | verified from source | `results/patch-adoption.json` | patch-adoption test; removed-release control |
| C-14 | Spec 604 first appears at block 9,830,527, 2026-12-29T18:59:36Z | verified on-chain | `results/runtime-deployment.json` | `tests/runtime-deployment.test.mjs`; tampered-spec control |
| C-15 | Ethereum seller received 139204717529182 base units of wTAO and sold 139204392346730 in 52 CoW trades for 5910264187026003134022 wei | verified on-chain | `results/eth_flows.csv`; pinned expectations | Ethereum replay; trade removal and duplication controls |
| C-16 | Seller ETH balance at block 26,741,387 was 7871339319984432504484 wei | verified on-chain | eth-verification.md | balance-drop control |
| C-17 | Six proofs share tag 1, a 98-byte journal, commitment hash, and genesis hash; journals differ | verified on-chain | `results/proof-structure.json` | `tests/proofs.test.mjs` |
| C-18 | Spec 502 first appears at block 9,695,241; spec 506 at 9,729,425; spec 507 at 9,730,747 | verified on-chain | `results/runtime-deployment.json` | runtime-deployment replay |
| C-19 | Halt block 9,833,943 remains spec 604 at 2026-12-30T06:22:48Z | verified on-chain | `results/runtime-deployment.json` | runtime-deployment replay |

## Unknowns

| Topic | Status |
|---|---|
| Root cause | unverified. Proof bytes were parsed, not verified. |
| Forged proof versus leaked key | unverified |
| Runtime 607 clearing on chain | unverified. Snapshot head is spec 604. PR #3606 is source only. |
| Lookonchain 19,049 TAO | unverified here. Reported as Base and Robinhood Chain activity. |
| Link between `0x6A06…8580` and `0xBace…913A` | unverified. Tornado withdrawals to `0x6A06…` are on chain; common control is not. |
| Attribution | not attempted |
| Live Wasm equals tag `v604` | unverified. Spec version matches; the Wasm was not rebuilt. |
