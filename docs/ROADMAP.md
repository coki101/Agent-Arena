# Development roadmap

The objective is a usable, measurable MVP with the shortest path to real data—not a feature-heavy demo.

## Definition of MVP complete

A user can open the dashboard and:
1. See current Solana token candidates and data freshness.
2. Open a token and inspect its normalized market snapshot.
3. See predictions made by all five agents.
4. See each prediction's exact creation time, reference price, horizon, confidence, and reasons.
5. See outcomes after the relevant horizon closes.
6. Compare agents using published metrics and sample counts.

No wallet connection or real trading is required.

## Phase 0 — Repository and deployment foundation

- [ ] Create the workspace and application folders.
- [ ] Add TypeScript, linting, formatting, and shared configuration.
- [ ] Create Cloudflare Pages project for the static web app.
- [ ] Create the Cloudflare Worker and D1 database.
- [ ] Configure GitHub Actions for typecheck, tests, and build.
- [ ] Add environment variable documentation and safe local development.
- [ ] Add a deployment smoke test.

Exit criteria: clean install, local development and both deployments work; no paid services are required.

## Phase 1 — Data ingestion

- [ ] Implement DEX Screener adapter for discovery and live pair snapshots.
- [ ] Use DEX Screener token batches (up to 30 mints per request) for bounded candidate refreshes.
- [ ] Implement GeckoTerminal adapter for selected-pool OHLCV and historical candles.
- [ ] Implement Jupiter Price V3 adapter for optional independent price checks.
- [ ] Implement provider cache, deduplication, global rate limiters, retry/backoff, and stale/conflicted-data flags.
- [ ] Persist source timestamp, received timestamp, provider, pair address, and normalized market snapshots in D1.
- [ ] Add Helius adapter for targeted risk checks on shortlisted candidates.
- [ ] Record provider usage and failures.
- [ ] Do not add Birdeye to the MVP.

Exit criteria: the dashboard/API can serve a bounded, fresh candidate list and the system records usable snapshots without exceeding free quotas.

## Phase 2 — Five deterministic agents

Implement one shared input/output contract and independent strategy modules.

- [ ] SCOUT: candidate discovery and activity acceleration.
- [ ] ORACLE: trend/volatility/mean-reversion features.
- [ ] SENTINEL: liquidity, concentration, and data-quality risk.
- [ ] MOMENTUM: price/volume/transaction acceleration.
- [ ] CONTRARIAN: contradiction checks, missing evidence, and confidence reduction.
- [ ] Add unit tests with fixed fixtures.
- [ ] Version each strategy.

Exit criteria: all five agents can process the same frozen snapshot and return validated, reproducible signals.

## Phase 3 — Prediction and evaluation engine

- [ ] Publish immutable predictions for 5m, 15m, 1h, and 4h horizons.
- [ ] Save reference prices and input snapshot hashes at publication time.
- [ ] Evaluate only after horizon expiry using persisted observations with recorded source and timestamps.
- [ ] Handle missing/stale/conflicted prices, liquidity filters, and time-window tolerance.
- [ ] Calculate direction accuracy, forward return, Brier score, adverse excursion, and sample count.
- [ ] Build separate leaderboards by horizon.
- [ ] Add a minimum sample threshold and "not enough data" state.
- [ ] Do not claim exact 5-minute scoring until the observed sampling cadence supports it.

Exit criteria: predictions cannot be silently edited and every displayed outcome can be traced to an observation.

## Phase 4 — Dashboard MVP

- [ ] Overview: market status, candidate count, recent predictions, provider health.
- [ ] Discover: searchable/filterable token list.
- [ ] Token detail: chart, market facts, agent decisions, prediction timeline.
- [ ] Agents: role, strategy version, latest signal, historical metrics.
- [ ] Leaderboard: horizon selector, metrics, sample counts.
- [ ] Responsive layout, loading/empty/error states.
- [ ] API polling with conservative intervals; no always-on socket requirement.

Exit criteria: all MVP flows work on desktop and mobile against live persisted data.

## Phase 5 — Controlled AI enrichment

- [ ] Connect Workers AI using a free-tier model verified in the account catalog.
- [ ] Add LLM only for contextual research, narrative classification, and concise explanations.
- [ ] Strictly validate structured model output.
- [ ] Add per-task inference budgets and daily Neurons guard.
- [ ] Add AI Gateway analytics/caching/rate limiting if useful.
- [ ] Ensure core predictions continue if AI is unavailable or quota is exhausted.

Exit criteria: LLM enriches the product but cannot block ingestion, deterministic signals, prediction recording, or evaluation.

## Phase 6 — Reliability and release

- [ ] Test provider outages, quota exhaustion, delayed and malformed data.
- [ ] Test duplicate scheduled invocations and idempotent writes.
- [ ] Add retention/aggregation policy for snapshots.
- [ ] Add basic operational dashboard and alerts.
- [ ] Document known coverage gaps and scoring methodology.
- [ ] Publish paper-only disclaimer.

Exit criteria: stable free-tier operation with visible freshness, failures, and quota usage.

## Fastest implementation order

Build in this order:
1. Phase 0 foundation.
2. Thin vertical slice: DEX Screener → one token → one persisted snapshot → one dummy prediction → one evaluation.
3. Add GeckoTerminal candles and Jupiter cross-checks for the selected token.
4. Add all five agents using the same stable contract.
5. Add leaderboard and token detail UI.
6. Add Helius risk enrichment.
7. Add Workers AI explanations last.

Do not build five AI chatbots, multi-agent debate loops, real trading, wallet management, R2 archives, or complex streaming before the prediction/evaluation loop is proven.
