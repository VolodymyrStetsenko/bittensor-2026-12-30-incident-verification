# Prior art and credit

This repository is an independent on-chain forensic verification and dependency-risk review. It is not a protocol audit.

## Already public before this repository

- [Stalkchain, 30 December 2026](https://stalkchain.com/news/suspected-tao-hacker-dumps-158000-tao-12m-eth-bittensor-halts) described the six-wallet pattern, the 52 CoW trades, and about 5,910.26 ETH from those trades. This repository recomputes those Ethereum figures from logs. It does not claim to have found them first.
- [RaoFoundation/subtensor pull request #3606](https://github.com/RaoFoundation/subtensor/pull/3606) names the six accounts and the block range 9,832,964–9,833,874. The account list was a lead. The bindings themselves were then read from chain data.
- [RISC Zero advisory GHSA-2hwm-f3w3-mqh4](https://github.com/risc0/risc0/security/advisories/GHSA-2hwm-f3w3-mqh4), published 2026-12-15T23:06:17Z, describes forged-receipt risk in `risc0-zkvm` through 3.1.0 and a fix in 3.2.0.
- [CertiK Pulse](https://skynet.certik.com/pulse) posts on 30 December 2026 summarized public reporting about the halt, the moved TAO, and later statements. Those posts are secondary reports. This repository does not treat them as chain evidence.

## What this repository independently reproduces

- The six bindings, proof hashes, free-balance transfers, halt block, and destination balance, from a cached archive snapshot.
- The Ethereum wTAO receipts, 52 CoW trades, and the later ETH balances named in the expectations file.

## What this repository adds

- A snapshot manifest and negative controls that fail when a trade, stake response, balance, block hash, parent hash, transfer payload, or binding event is removed or altered.
- A structural parse of the six proof payloads: tag, journal fields, and trailer. Integrity is not verified.
- A release-versus-deployment table: GitHub publish time and `risc0-zkvm` pin, beside the first on-chain block of each spec version.

The seven releases after 16 December that still pin 3.1.0 were already noted in public commentary. This repository checks the lockfiles and adds the on-chain spec timeline. It does not claim priority for the release count.
