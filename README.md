# token-radar-01

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/ty-kepo/token-radar-01/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/ty-kepo/token-radar-01/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

A Node 22 program (`main.ts`, standard library only, no network) that builds a token launch radar over a sealed DefiLlama snapshot of 758 protocols. It accounts for every protocol: 416 whose token already trades (set aside as the market's own values), 342 that record no token — of which 145 are wrapped, staked or bridged products of trading tokens (set aside with their reasons) — and the remaining **197 pre-token protocols, all of them ranked**, the 40-protocol watchlist included by construction.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../kit/input/snapshot.json
```

It writes `board.json` (197 rows), the dashboard data, `dashboard/`, `screenshots/` and `dossier.json` to `out/` (in the grader's container it writes to `/output` and reads `/input/snapshot.json`). Running it twice produces byte-identical output: no clock, no `Math.random`, every iteration in sorted order, the bootstrap driven by a fixed-seed PRNG.

## Model (radar-3)

- **Size curve.** A Huber fit of log market cap on log TVL over the 88 live, non-wrapped comparables (global slope 0.44). Each category keeps its own line, shrunk toward the global one (slope by n/(n+20), intercept by n/(n+2)); the implied multiple is clamped to 0.02×–3×.
- **Growth & maturity.** A tanh tilt from the 7-day TVL change (weight 0.30) and a log-age maturity term (0.55–1.0 over four years): time run with no token counts, with diminishing returns.
- **Launch odds.** The share of similar-age, similar-size peers that already record a token, smoothed toward the category rate. Held-out AUC 0.762 (224 protocols scored on a table that never saw them).
- **Uncertainty.** 240 deterministic bootstrap refits of the curve; every row carries its p10–p90 rank and value ranges.
- **Farm economics.** For $100/$500/$2,500 tiers: share of TVL, a pro-rata slice of the implied value (labelled scenario arithmetic), chain gas estimates, hold windows, and an 8-step costed farm plan per protocol.

The evidence is computed from the snapshot itself and shown on the dashboard: a held-out valuation backtest (every fifth comparable held out; typical prediction error ×2.35, 35% within 2×, 80% interval covering 71%) and the held-out odds check (AUC 0.762, 58% predicted vs 53% observed). The dashboard recomputes each row's implied value and farm tiers in the page, from the same inputs, so the board and the page can be compared on sight.

A protocol "records no token" when the snapshot carries no market cap, CoinGecko id or symbol for it — the record, not proof. Implied value is this radar's own estimate, not a price and not a promise.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
