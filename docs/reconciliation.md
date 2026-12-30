# Financial reconciliation

Amounts are copied from the pinned expectations and the replay outputs. Categories are not added together.

## TAO free balance

| Item | TAO | Source |
|---|---|---|
| Bound accounts to `5FyabsKf…` | 195013.593005253 | flows.csv |
| Bound accounts to `5GnZ9yNh…` | 34142.98780179 | flows.csv |
| Combined outflow from bound accounts | 229156.580807043 | sum of the two rows |
| `5FyabsKf…` free balance at block 9,833,943 | 69161.295750508 | end-state.csv |

The destination balance is not equal to the inflow minus a single sale. `5FyabsKf…` also sent TAO onward inside the scanned range. Those later transfers are listed in flows.csv and are not subtracted here as a loss figure.

## TAO staked / alpha

| Account | Netuid | Amount | Unit |
|---|---|---|---|
| `5GYLM5xL…` | 0 | 20370.586848301 | root stake, recorded as rao of the runtime stake field |

Other netuids are not present in that account's stake response. Alpha on non-root subnets is not converted to TAO.

## wTAO

| Item | Base units, 9 decimals |
|---|---|
| Received by `0xBace…` | 139204717529182 |
| Minted directly to `0xBace…` | 129254393540730 |
| Sold through CoW | 139204392346730 |

## ETH

| Item | Wei |
|---|---|
| Bought in 52 CoW trades | 5910264187026003134022 |
| Seller balance at block 26,741,387 | 7871339319984432504484 |

The CoW purchase total and the wallet balance are different measurements.

## Out of scope

- Base
- Robinhood Chain
- The Bittensor-to-Ethereum bridge accounting beyond the Ethereum wTAO logs above
- USD prices
