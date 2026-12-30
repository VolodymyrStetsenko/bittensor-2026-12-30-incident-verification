# Dependency patch adoption

This is a dependency-governance note. It is not a finding that the advisory caused the incident.

Advisory [GHSA-2hwm-f3w3-mqh4](https://github.com/risc0/risc0/security/advisories/GHSA-2hwm-f3w3-mqh4) was published at 2026-12-15T23:06:17Z. The fixed `risc0-zkvm` version named there is 3.2.0.

`npm run reproduce` regenerates this table from the hashed GitHub snapshots and the runtime-deployment replay. See [runtime-deployment.md](runtime-deployment.md).

| Tag | Published UTC | Commit | `risc0-zkvm` | Lockfile line | First on-chain block of that spec | First-block time UTC |
|---|---|---|---|---|---|---|
| v502 | 2026-12-15T00:11:52Z | `5bc718c48d93444b17787504affebda7999fd53a` | 3.1.0 | [15728](https://github.com/RaoFoundation/subtensor/blob/5bc718c48d93444b17787504affebda7999fd53a/Cargo.lock#L15728) | 9,695,241 | 2026-12-10T23:58:24Z |
| v506 | 2026-12-15T16:20:44Z | `536013fa7f00bff3aa254cc818d80d64da4772c9` | 3.1.0 | [15772](https://github.com/RaoFoundation/subtensor/blob/536013fa7f00bff3aa254cc818d80d64da4772c9/Cargo.lock#L15772) | 9,729,425 | 2026-12-15T17:57:12Z |
| v507 | 2026-12-15T23:34:53Z | `c105acbefb108ef76170fcffeedd01a676ae2b40` | 3.1.0 | [15772](https://github.com/RaoFoundation/subtensor/blob/c105acbefb108ef76170fcffeedd01a676ae2b40/Cargo.lock#L15772) | 9,730,747 | 2026-12-15T22:21:36Z |
| v508 | 2026-12-16T20:37:08Z | `2ef149c0960e9e5495af2833b35574cb4e69ee8a` | 3.1.0 | [15731](https://github.com/RaoFoundation/subtensor/blob/2ef149c0960e9e5495af2833b35574cb4e69ee8a/Cargo.lock#L15731) | 9,737,440 | 2026-12-16T20:40:48Z |
| v509 | 2026-12-18T15:51:56Z | `30a3d5cd5ab804e570d2e0c22b278cb426687f67` | 3.1.0 | [15731](https://github.com/RaoFoundation/subtensor/blob/30a3d5cd5ab804e570d2e0c22b278cb426687f67/Cargo.lock#L15731) | 9,750,433 | 2026-12-18T16:00:48Z |
| v600 | 2026-12-18T19:41:09Z | `e51a5410a594c9e9db91ea3cac66c093e0c832ce` | 3.1.0 | [15731](https://github.com/RaoFoundation/subtensor/blob/e51a5410a594c9e9db91ea3cac66c093e0c832ce/Cargo.lock#L15731) | 9,751,811 | 2026-12-18T20:36:24Z |
| v601 | 2026-12-21T21:58:07Z | `26b0fa5537fa93668b3292f3f00563fcc9e291f3` | 3.1.0 | [15733](https://github.com/RaoFoundation/subtensor/blob/26b0fa5537fa93668b3292f3f00563fcc9e291f3/Cargo.lock#L15733) | 9,773,892 | 2026-12-21T22:12:36Z |
| v602 | 2026-12-22T21:37:57Z | `2b776f21d01eab2c6bab28d8157d764448fa9040` | 3.1.0 | [15733](https://github.com/RaoFoundation/subtensor/blob/2b776f21d01eab2c6bab28d8157d764448fa9040/Cargo.lock#L15733) | 9,781,144 | 2026-12-22T22:23:00Z |
| v603 | 2026-12-27T19:56:15Z | `8f13c4442fd62a29c7f850e1244cc9053104ebb1` | 3.1.0 | [15733](https://github.com/RaoFoundation/subtensor/blob/8f13c4442fd62a29c7f850e1244cc9053104ebb1/Cargo.lock#L15733) | 9,816,432 | 2026-12-27T20:00:36Z |
| v604 | 2026-12-29T19:21:47Z | `c8bd005c7df37d4144a8d11881c51f6cfd2392d1` | 3.1.0 | [15736](https://github.com/RaoFoundation/subtensor/blob/c8bd005c7df37d4144a8d11881c51f6cfd2392d1/Cargo.lock#L15736) | 9,830,527 | 2026-12-29T18:59:36Z |

v507 was published 28 minutes after the advisory timestamp. v502 and v506 were published earlier the same day.

Spec 604 was already live at 18:59:36 UTC on 29 December. The GitHub release timestamp for `v604` is 19:21:47 UTC. Release time and first on-chain block are different events.

The incident scan, blocks 9,832,900–9,833,943, is entirely spec 604.
