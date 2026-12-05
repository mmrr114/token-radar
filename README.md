# Token Radar

[![token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/competitions/token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/mmrr114/token-radar/rank.svg)](https://make.fun/competitions/token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/mmrr114/token-radar/reward.svg)](https://make.fun/competitions/token-radar-01)

A token launch radar: a ranked board of pre-token protocols by implied token
value, with concrete farm plans for each. Entry for the
[make.fun token-radar-01 bounty](https://make.fun/competitions/token-radar-01)
("Build the best token launch radar").

## What it does

`main.ts` (Node 22, standard library only) reads the sealed DefiLlama snapshot
at `/input/snapshot.json` (758 protocols, 40-protocol watchlist of large
pre-token protocols, floor $50M, as of 2026-11-14), scores every pre-token
protocol with one uniform value model, and writes:

- `output/board.json` — 200 ranked rows (40 watchlist + 160 early pre-token
  rows); the 24 live-token protocols are kept in a separate section, never
  mixed into the ranked board
- `output/data.js` + `dashboard/` — the static dashboard (sortable/filterable
  board, per-protocol detail view)
- `output/screenshots/` — board, detail and filtered views of the dashboard
- `output/dossier.json` — the judge's dossier, built with the vendored
  `vendor/makefun-board.ts`

## The value model (`lib/model.ts`, `radar-2`)

One scoring function applied uniformly to every row — no protocol-name
special-casing:

```
implied = TVL × 0.25 × category × growth × chains × age-curve × scale
```

- **Category multiple:** Risk Curators / Chains 1.15, RWA / Onchain Capital
  Allocators 1.10, Yield / Basis Trading 1.05, Dexs / Derivatives / Insurance /
  Payments 0.95, Staking / Governance / Stablecoin Wrapper 0.90, else 1.00
- **Growth:** `1 + clamp(change_7d, −60, 120) / 100 × 0.5`
- **Chain breadth:** `1 + 0.04 × min(chains, 12)`
- **Age curve:** `0.55 + 0.45 × (1 − exp(−age_days / 540))` (unknown age = 365d)
- **Scale:** `clamp((TVL / 1e8)^−0.05, 0.85, 1)` — mega-TVL prices nearer book

Top of the board (v1): Steakhouse Financial $800.7M, Gauntlet $502.3M,
Veda $457.4M, USDD $221.5M, Upshift $171.6M.

## Farm plans

Every board row carries 7 concrete farm steps from category-aware templates
(curator vaults, RWA minting, lending supply+borrow, DEX LP, basis vaults,
restaking, chain staking, perps, bridges, insurance, payments, …), each with
concrete capital, gas cost and duration — real steps, not slogans.

## Run it locally

```sh
mkdir -p out
MAKEFUN_OUTPUT_DIR=out node main.ts --input <path-to-snapshot.json>
```

Then open `out/dashboard/index.html` in a browser. The dashboard is fully
static with no network references.

## License

MIT — see [LICENSE](LICENSE).
