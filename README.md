# Bittensor incident, 30 December 2026: on-chain verification

Independent on-chain forensic verification and dependency-risk review. This is not a protocol audit.

Read-only verification of public chain data around the post-quantum key-migration calls on Bittensor. `verify.mjs` recomputes the Bittensor checks. `verify-eth.mjs` recomputes the Ethereum checks. `scripts/runtime-deployment.mjs` recomputes the first on-chain block of each listed runtime spec. Both chain verifiers write under [results/](results/).

This repository records what the chains show. It does not decide who controlled any key, and it does not treat a published report as a chain fact.

## Scope

| | |
|---|---|
| **Confirmed on-chain** | Six unsigned `pqKeys.migrateWithCommitment` extrinsics in blocks 9,832,900–9,833,943, all binding the same ML-DSA-65 commitment. Free-balance transfers out of those accounts. Signature form of those outflow extrinsics. Head block 9,833,943 at 06:22:48 UTC, runtime spec 604. Ethereum wTAO receipts, CoW trades, and later ETH balances named in [results/eth-verification.md](results/eth-verification.md). First on-chain blocks of specs 502, 506–509, and 600–604. |
| **From reports only** | Lookonchain’s 19,049 TAO figure, which other write-ups place on Base and Robinhood Chain. USD prices. Discord and exchange statements. The claim that runtime 607 was already deployed: the public head observed here is still spec 604. |
| **Hypothesis** | Whether the migration proofs were forged, or the account seeds leaked. Whether RISC Zero advisory GHSA-2hwm-f3w3-mqh4 is the cause. Whether `0x6A06…8580` and `0xBace…913A` share a controller. |
| **Not done** | Proofs were hashed, not verified. Base and Robinhood Chain were not queried. The live Wasm was not rebuilt from tag `v604`. No exploit was reproduced. No forged proof was created. No attribution. |

## Findings

**1. Six accounts received the same commitment, from unsigned calls.**
A scan of blocks 9,832,900 through 9,833,943 found six `pqKeys.migrateWithCommitment` extrinsics, at blocks 9,832,964, 9,833,544, 9,833,666, 9,833,678, 9,833,777 and 9,833,874. Each call was unsigned, succeeded, and emitted `pqKeys.PqCommitmentBound`. Each commitment was ML-DSA-65 with hash `0x6d02bcd2e91844ba383cf7cead4b44d3d5764f2648b1f4a72354711b1cbbfb72`. Each proof was 223,298 bytes. The six proof SHA-256 values are distinct, so the proofs are not byte-identical. See [results/migrations.csv](results/migrations.csv).

The first of those six, at 03:07:00 UTC, is earlier than the five blocks named in several early reports. Runtime 607 source later lists the same six accounts. That source list is not itself an on-chain observation; the scan is.

**2. Five of the six accounts then moved free balance. One did not.**
Outflow extrinsics were signed by the bound account. Five used an ML-DSA-65 signature that also embedded public key `0x40f1ae40…`. The later transfer from `5G6XXKA1…` used an ML-DSA-65 signature without embedding the key again.

| Account | Bound | Free-balance destination | TAO |
|---|---|---|---|
| `5G6XXKA1VYNQUYENJYjPvAzpms5p2m1kBZAtz7w5m9M1Wztn` | 03:07:00 | `5GnZ9yNh…Q8GQgXJJ` | 34,142.98780179 |
| `5FS3tiGfwi2g8YhCHC2cpvJ4YyBWgXX2sjvFRk9e53PYpvaU` | 05:03:00 | `5FyabsKf…GZcgTx6ZtL` | 30,267.279536396 |
| `5GYrTnhReLXCyhj7YZAWFFaDa1tZDUdnX6ZTqghNm4SSVP7K` | 05:29:48 | `5FyabsKf…GZcgTx6ZtL` | 25,253.026886386 |
| `5H7Tdwq3yVtv9NqdMuBmw8wQeoHVSP3VGXHKV3xwULqDt73C` | 05:49:36 | `5FyabsKf…GZcgTx6ZtL` | 31,429.519155869 |
| `5GUkyA37dHnc1rEijDtvBe5yYNCpaNjaHGqB7DY9Kb2KgSj3` | 06:09:00 | `5FyabsKf…GZcgTx6ZtL` | 108,063.767426602 |
| `5GYLM5xLj3rDmMLCYeagfbZG8Pa7V3jaxFGcPyzYc6YR7iYC` | 05:27:24 | none observed | 0 |

The four transfers to `5FyabsKf…` sum to **195,013.593005253 TAO**. The two transfers to `5GnZ9yNh…` sum to **34,142.98780179 TAO**. Together: **229,156.580807043 TAO**. At block 9,833,943, `5FyabsKf…` held **69,161.295750508 TAO** free and no stake. `5GYLM5xL…` still held the commitment, had not revealed a PQ key, and had **20,370.586848301 TAO** staked on netuid 0. `EcFrozen` was false.

A rounded report of 195,014 TAO is consistent with the four transfers to `5FyabsKf…`. A rounded report of about 229,000 TAO is consistent with the six free-balance transfers together. Neither rounded figure is the chain amount.

**3. The public chain head was still the halt block, on runtime 604.**
At the verification run, `archive.chain.opentensor.ai` reported head 9,833,943 at 2026-12-30 06:22:48 UTC and spec version 604. Runtime code BLAKE2b-256 was `0xd64f4d424435dc3fe6938f9ffaea60394fc3f2aff4640241715c7f7e143dbcaf`. No later block was available, so the runtime-607 clearing described in GitHub could not be observed on chain.

**4. Tag `v604` pins `risc0-zkvm` 3.1.0.**
The live runtime reports spec 604. GitHub tag `v604` resolves to commit `c8bd005c7df37d4144a8d11881c51f6cfd2392d1`, whose `runtime/src/lib.rs` sets `spec_version: 604` and whose `Cargo.lock` pins `risc0-zkvm` 3.1.0. That version is inside the range named by [GHSA-2hwm-f3w3-mqh4](https://github.com/risc0/risc0/security/advisories/GHSA-2hwm-f3w3-mqh4), fixed in 3.2.0. Spec 604 first appears at block 9,830,527, 2026-12-29 18:59:36 UTC. The GitHub release timestamp for `v604` is 19:21:47 UTC. The pin is not proof that forged receipts were used. The Wasm was not rebuilt, so the tag is not proven to be the exact source of the live code hash.

**5. Ethereum: `0xBace…913A` received and sold wTAO.**
In Ethereum blocks 26,739,999–26,742,977, `0xBace839997FeAa8BDB0E2cA9485D8D4cFbFc913A` received **139,204.717529182 wTAO**, of which **129,254.39354073** was minted directly to it. It sent **139,204.39234673 wTAO** to CoW settlement in 52 transfers. The 52 CoW `Trade` events sold that same wTAO amount and bought **5,910.264187026003134022 ETH**. At block 26,741,387, the first block at or after 06:40 UTC, the wallet held **7,871.339319984432504484 ETH**. By block 26,741,535 its ETH balance was 0, and `0x1c566608eb90d524abeb06c5dc4f588ec1f38970` and `0x0cbd98b201692c70594ffafe4bfb2dbc2612fa0b` held 3,935.6694827588 ETH and 3,935.669496410183563684 ETH. The CoW purchase total and the later wallet balance are different quantities.

Separately, the Tornado Cash 100 ETH pool shows five withdrawals to `0x6A067EaeD8D0D428B0EeAc239C9c111100EA8580` in that window, net **498.1725 ETH** after fees. That funding path does not identify the controller of `0xBace…`.

## Fund flow

```mermaid
flowchart LR
  A["5G6XXKA1<br/>bound 9832964"] -->|"34142.98780179 TAO"| C["5GnZ9yNh…Q8GQgXJJ"]
  B["5FS3tiGf<br/>bound 9833544"] -->|"30267.279536396 TAO"| D["5FyabsKf…GZcgTx6ZtL"]
  E["5GYrTnhR<br/>bound 9833678"] -->|"25253.026886386 TAO"| D
  F["5H7Tdwq3<br/>bound 9833777"] -->|"31429.519155869 TAO"| D
  G["5GUkyA37<br/>bound 9833874"] -->|"108063.767426602 TAO"| D
  H["5GYLM5xL<br/>bound 9833666"] -->|"stake 20370.586848301 TAO still held"| H
  C -->|"10000 TAO"| I["5FZKKbgP…tN6JJ"]
  C -->|"24142.987503723 TAO"| D
  D -->|"free 69161.295750508 TAO at 9833943"| D
```

![Verified free-balance flows](results/fund-flow.svg)

## Reproduce

Node **24.24.0** is required. The same version is pinned in [`.nvmrc`](.nvmrc), `package.json` `engines`, and CI.

```bash
git clone https://github.com/VolodymyrStetsenko/bittensor-2026-12-30-incident-verification
cd bittensor-2026-12-30-incident-verification
npm ci --ignore-scripts
npm run reproduce
```

`npm run reproduce` checks the snapshot manifest, replays both chain verifiers from the cache, regenerates the runtime-deployment timeline and the patch-adoption table, and runs the tests, including the negative controls.

Expected result: the command exits 0. The Bittensor replay reports `0 failed, 0 incomplete`. The Ethereum replay reports the pinned CoW total `5910264187026003134022 wei`. The timeline reports spec 604 first at block 9,830,527. The test run reports no failures.

Default mode is replay. Replay reads the cached JSON-RPC responses under `data/` and the GitHub snapshots under `data/github/`. A cache miss fails the run. Replay does not contact the network.

Live mode re-derives the same checks from the public endpoints and does not rewrite the committed snapshot:

```bash
MODE=live node --max-old-space-size=4096 verify.mjs
MODE=live node verify-eth.mjs
MODE=live node --max-old-space-size=4096 scripts/runtime-deployment.mjs
MODE=live node scripts/patch-adoption.mjs
```

Or:

```bash
npm run verify:live
npm run timeline:live
```

| Variable | Default | Use |
|---|---|---|
| `MODE` | `replay` | `replay` reads the snapshot. `live` re-queries the public endpoints. |
| `BT_RPC` | `https://archive.chain.opentensor.ai` | Bittensor archive HTTP RPC |
| `SCAN_FROM` | `9832900` | First block of the migration scan |
| `ETH_RPC` | `https://ethereum.publicnode.com` | Ethereum JSON-RPC |
| `OFFLINE` | set by replay | `1` = cache only |

`@polkadot/api` is pinned in `package-lock.json`. Metadata v14+ is decoded with `@polkadot/api`.

The scripts exit with status 1 if a check fails. Notes do not fail the run.

To refresh the snapshot hashes after an intentional cache update:

```bash
npm run manifest
```

## Prior art

Stalkchain already published the six-wallet pattern and the 52 CoW trades. Subtensor PR #3606 names the six accounts. This repository recomputes those chain facts and adds the snapshot checks, negative controls, proof-structure parse, and release-versus-deployment table. See [docs/prior-art.md](docs/prior-art.md).

## Further pages

- [docs/claims.md](docs/claims.md)
- [docs/reconciliation.md](docs/reconciliation.md)
- [docs/patch-adoption.md](docs/patch-adoption.md)
- [docs/runtime-deployment.md](docs/runtime-deployment.md)
- [timeline.md](timeline.md)
- [addresses.md](addresses.md)
- [sources.md](sources.md)
- [results/verification.md](results/verification.md)
- [CITATION.cff](CITATION.cff)
- [SECURITY.md](SECURITY.md)

Independent analysis. No attribution. No exploit. Author: Volodymyr Stetsenko.

## License

[MIT](LICENSE)
