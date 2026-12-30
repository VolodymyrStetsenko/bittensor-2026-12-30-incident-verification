# Sources

Primary data are the cached RPC responses under `data/` and the GitHub snapshots under `data/github/`. The links below are the public endpoints and documents used to decide what to check. A news figure is not a verification result.

## Chain endpoints

- Bittensor archive HTTP RPC: [https://archive.chain.opentensor.ai](https://archive.chain.opentensor.ai)
- Ethereum JSON-RPC used for the cached run: [https://ethereum.publicnode.com](https://ethereum.publicnode.com)
- Fallbacks configured in `verify-eth.mjs`: [https://cloudflare-eth.com](https://cloudflare-eth.com), [https://eth.drpc.org](https://eth.drpc.org)
- Taostats `/api/block/v1` returned HTTP 410 during preparation and was not used.

## Chain explorers

These explorers are human lookup aids. The verification scripts recompute the figures from RPC responses, not from explorer pages.

- Bittensor: [https://taostats.io](https://taostats.io), [https://bittensor.subscan.io](https://bittensor.subscan.io)
- Ethereum: [https://etherscan.io](https://etherscan.io)

## Code and advisories

- [RaoFoundation/subtensor pull request #3397](https://github.com/RaoFoundation/subtensor/pull/3397), merged 9 December 2026. The public repository that holds the pull request is `RaoFoundation/subtensor`.
- AI review sticky comment on that pull request: [issuecomment-7520174561](https://github.com/RaoFoundation/subtensor/pull/3397#issuecomment-7520174561), last updated 9 December 2026 18:53:47 UTC.
- Design note headed “prototype; not deployable”: [docs/pq-migration/design.md at the reviewed commit](https://github.com/RaoFoundation/subtensor/blob/4672aea7d31261cb3be9c46eaf2fc563409e8120/docs/pq-migration/design.md)
- Runtime tag matching the live spec version: [v604](https://github.com/RaoFoundation/subtensor/tree/v604), commit `c8bd005c7df37d4144a8d11881c51f6cfd2392d1`
- [Cargo.lock at that commit](https://github.com/RaoFoundation/subtensor/blob/c8bd005c7df37d4144a8d11881c51f6cfd2392d1/Cargo.lock), `risc0-zkvm` 3.1.0
- [RISC Zero advisory GHSA-2hwm-f3w3-mqh4](https://github.com/risc0/risc0/security/advisories/GHSA-2hwm-f3w3-mqh4), 15 December 2026
- [RaoFoundation/subtensor pull request #3606](https://github.com/RaoFoundation/subtensor/pull/3606), runtime 606 and 607 source. Deployment of 607 was not observable on the halted public head.
- [clear_invalid_bindings.rs](https://github.com/RaoFoundation/subtensor/blob/f28fe2cc5b6354987f56e90626a4657fb78a03fa/pallets/pq-keys/src/migrations/clear_invalid_bindings.rs), the source list of six accounts. The accounts were then checked on chain.

## Reports used only as leads

These were read to know which claims to test. They are not evidence.

- [BSC News, 30 December 2026](https://bsc.news/news/bittensor-hack-quantum-key-migration)
- [Stalkchain write-up](https://stalkchain.com/news/suspected-tao-hacker-dumps-158000-tao-12m-eth-bittensor-halts)
- [Lookonchain feed item on the wTAO sale](https://www.lookonchain.com/feeds/88108)
- [TokenPost on runtime 607](https://www.tokenpost.com/news/technology/84083)
- [CertiK Pulse](https://skynet.certik.com/pulse), secondary reporting on 30 December 2026
