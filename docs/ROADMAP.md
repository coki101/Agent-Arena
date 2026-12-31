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

## Phase 0 — Foundation

**Implementation status: Phase 0 foundation is implemented, deployed, and production API/CORS smoke-tested successfully (7/7 checks on 31 Dec 2026).**

- [x] Establish npm Workspaces and frontend/backend/shared separation.
- [x] Add React/Vite/TypeScript frontend and the five route shells.
- [x] Add Hono API, health checks, system status, agent catalogue, and version endpoint.
- [x] Add D1 SQL schema, versioned migration, idempotent seed, and migration scripts.
- [x] Add Drizzle D1 runtime adapter and typed schema.
- [x] Prepare Workers AI binding without inference.
- [x] Prepare daily idempotent Cron Trigger recorder.
- [x] Add Vitest and Playwright test suites.
- [x] Remove GitHub Actions; document Cloudflare-native Builds and Wrangler manual deployment.
- [x] Generate and commit `package-lock.json` from a clean npm install.
- [x] Verify `npm ci` from a clean checkout.
- [x] Run lint, typecheck, unit tests, local D1 migrations/seed, browser tests, production builds, and dependency audit successfully.
- [x] Apply migrations and seed to production D1; deploy the connected Worker; create and connect the Pages project.
- [x] Complete the first Pages Git deployment and publish the frontend on `agent-arena-web.pages.dev`.
- [x] Verify public API endpoints, seeded agent catalogue, and Pages-origin CORS against production (7/7 smoke checks passed on 31 Dec 2026).
- [ ] Open the production Pages dashboard in a browser and confirm all five routes render correctly.
- [ ] Observe the first scheduled 03:00 UTC Cron execution and confirm its record in D1.

Exit criteria: clean install, local development and both deployments work; no paid services are required.

## Phase 1 — Data ingestion

**Implementation status:** the implementation is in review on `phase-1-market-data` (Draft [PR #3](https://github.com/coki101/Agent-Arena/pull/3)). The branch is not production-deployed; migration `0002_market_data.sql` has not been applied to the production D1 database.

Implemented in code:
- [x] DEX Screener adapter for Solana profile/boost discovery and token-pair snapshots.
- [x] DEX Screener token batches up to 30 mints per request.
- [x] GeckoTerminal new/trending-pool discovery and native OHLCV history for selected pools.
- [x] Jupiter Price V3 optional independent price checks, including explicit null/unavailable observations for omitted mints.
- [x] Provider response cache, candidate deduplication, provider/group rate budgets, cooldown, bounded retries, and stale/conflicted-data flags.
- [x] Persist source/provider timestamps, pool identity, normalized observations, native candles and immutable market snapshots in D1.
- [x] Freeze independent provider observations and Helius on-chain validation into shared snapshot schema version 1.0.
- [x] Optional, bounded Helius SPL Token / Token-2022 mint validation.
- [x] Record provider request usage, failures, rate limits and ingestion-run summaries.
- [x] Keep Birdeye out of the free-tier MVP.
- [x] Add read-only API routes and frontend Discover, Token Detail and Provider/System Status views.
- [x] Remove GitHub Actions; retain Cloudflare-native Builds and local Wrangler validation.

Validation and release gates still open:
- [ ] Run clean `npm ci`, lint, TypeScript checks, unit tests and web/Worker builds on this branch.
- [ ] Run Playwright E2E on the branch and resolve all failures.
- [ ] Apply migrations to a local D1 database and test the complete ingestion pipeline with fixtures.
- [ ] Run controlled low-volume live provider checks and verify current response fields, quotas, omission and retry behaviour.
- [ ] Test staggered Cron execution, D1 writes/locks and idempotency in a non-production environment.
- [ ] Measure Worker CPU consumption on the free tier and reduce batch sizes if any invocation approaches the 10 ms limit.
- [ ] Review and approve the migration before applying it to production D1.
- [ ] Deploy the Worker/Pages branch only after explicit production approval.

**Exit criteria:** all local, D1-fixture, provider-contract and non-production Cron checks pass; the bounded data API returns traceable observations and shared snapshots without exceeding free-tier limits. Phase 1 is not complete until these checks are verified.

## Phase 2 — Five deterministic agents

**Implementation status:** implemented on `phase-1-market-data`. All five versioned strategies consume the same frozen Phase 1 snapshot and persist one immutable signal per agent/snapshot. Outputs are signals, not price forecasts or trade instructions.

- [x] SCOUT: short-window volume acceleration and buy-side activity.
- [x] ORACLE: multi-horizon trend and mean-reversion checks.
- [x] SENTINEL: liquidity, valuation stretch, and data-quality risk checks.
- [x] MOMENTUM: short-term price, volume, and transaction acceleration.
- [x] CONTRARIAN: overextension, reversal, and provider disagreement checks.
- [x] Persist deterministic scores, confidence, reason codes, snapshot identity, and strategy version in D1.
- [x] Expose latest signal per agent and token-specific signal history through read-only API routes.
- [x] Display the latest signal and rationale on the Agents page.

Exit criteria: all five agents process the same immutable input, persist versioned and explainable outputs, and expose them through the app. Prediction horizons, immutable forecasts, and outcome scoring remain Phase 3.

## Phase 3 — Prediction and evaluation engine

- [ ] Publish immutable predictions for 5m, 15m, 1h, and 4h horizons.
- [ ] Save reference prices and input snapshot hashes at publication time.
- [ ] Evaluate only after horizon expiry using persisted observations with recorded source and timestamps.
- [ ] Handle missing/stale/conflicted prices, liquidity filters, and time-window tolerance.
- [ ] Calculate directional accuracy, forward return, Brier score, adverse excursion, and sample count.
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

- [ ] Verify a free-tier Workers AI model in the account catalog.
- [ ] Add LLM only for contextual research, narrative classification, and concise explanations.
- [ ] Strictly validate structured model output.
- [ ] Add per-task inference budgets and daily Neurons guard.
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

## Phase 1 gates

- [ ] Complete Phase 1 local D1 migration verification and the fixture-driven full pipeline test.
- [ ] Complete Phase 1 provider connectivity checks and browser E2E tests.
- [ ] Deploy Phase 1 only after PR review and approval; apply migration `0002_market_data.sql` to production D1.
