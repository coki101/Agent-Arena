# Agent Arena — Hybrid Intelligence Platform

## Product definition
Agent Arena is a Solana market-intelligence and autonomous-agent evaluation platform. It combines:
- **Market intelligence:** discover assets, preserve source evidence, normalize observations and publish quality-aware snapshots.
- **Agent arena:** run independent, deterministic and versioned strategies against the same immutable snapshot.
- **Performance intelligence:** create immutable directional predictions, evaluate them after fixed horizons and rank agents only from observed outcomes.
- **AI enrichment (later):** add contextual summaries and research assistance. AI does not control core scores, predictions or evaluations.

The operating model is free-first. The MVP must work without paid data providers, paid databases, wallet custody, token issuance or trade execution. Optional paid tiers may later offer higher refresh rates, longer history, exports or research workflows only after demand is validated.

## Runtime topology
```text
Solana ecosystem / public data providers
        |
        v
Provider adapters -> validation -> normalization -> provenance & quality
        |                                      |
        v                                      v
D1 provider cache, budgets, health       immutable market snapshots
                                               |
                                               v
                                      deterministic Agent Runtime
                                               |
                                      immutable agent signals
                                               |
                                               v
                                    Prediction & Evaluation Engine
                                               |
                                      leaderboard / performance API
                                               |
                                               v
Cloudflare Pages (React + Vite) <----> Cloudflare Worker (Hono API)
                                               |
                         optional Workers AI enrichment (non-critical)
```

## Technology decisions
| Layer | Decision | Reason |
|---|---|---|
| Web | React + Vite + TypeScript + Pages | Existing app; static hosting and fast iteration |
| API/runtime | Cloudflare Workers + Hono | Existing deployable and edge API |
| Database | D1 + additive SQL migrations | Relational entities, immutable evidence, simple operations |
| Contracts | TypeScript + Zod | Shared API and domain validation |
| Agents | Deterministic TypeScript strategies | Reproducible, cheap, explainable decisions |
| AI | Workers AI, optional later | Contextual enrichment only; not a dependency for core operation |
| Async processing | Cron now; Queues only when job volume/retries justify it | Avoid introducing infrastructure before it solves a real bottleneck |
| Object storage | R2 only when raw payload/history volume justifies it | D1 remains source of truth for relational records |
| Coordination | Existing D1 locks; Durable Objects only if contention becomes real | Avoid premature distributed state |

This is a **modular monolith**, not a microservice fleet. Keep domain boundaries in the Worker deployment to avoid network hops, duplicated infrastructure and operational overhead.

## Domain boundaries
```text
apps/
  web/src/
    pages/                  dashboard, discovery, token detail, agents, leaderboard, system
    features/               market, agent activity, performance
    components/
  worker/src/
    api/                    Hono routes and middleware
    modules/
      market-data/
        providers/          HTTP adapters
        normalization/      provider payload -> domain types
        quality/            freshness, conflicts, usability
        ingestion/          bounded orchestration
        repository/         D1 persistence
      agents/
        strategies/         deterministic strategy implementations
        engine.ts           common snapshot -> five signals
        repository.ts
      evaluation/
        engine.ts           immutable predictions and scoring rules
        repository.ts       persistence, matured evaluation, leaderboard
      enrichment/           optional Workers AI tasks (later)
    scheduler/              cron orchestration
packages/
  shared/                   API contracts, schemas and public domain types
migrations/                 additive D1 migrations
scripts/                    checks and operational scripts
docs/
```

## Data and correctness invariants
1. Provider payloads are untrusted until validated.
2. Missing metrics remain `null`; never coerce missing values to zero.
3. Every observation retains provider, source timestamp, fetch timestamp and quality flags.
4. Snapshots are immutable and include provenance.
5. Every agent receives the exact same snapshot ID and schema version.
6. Signals and predictions are immutable and idempotent.
7. Only bullish/bearish signals with valid or partial quality and a positive reference price create predictions. Neutral/abstain signals do not enter directional accuracy.
8. Evaluations use a market snapshot captured at or after the target horizon, never a snapshot from before the target time. If no valid future observation arrives within the tolerance window, the result is marked unavailable rather than fabricated.
9. Leaderboard accuracy excludes flat and unavailable results from its directional denominator. Always display sample size and horizon.
10. No wallet custody, auto-trading or token launch is part of the MVP.

## Evaluation methodology
Initial horizons: 5m, 15m, 1h and 4h. A prediction stores its reference price, direction, strategy version, source snapshot and target time. Evaluation selects the closest valid/partial snapshot in the post-target tolerance window. Directional accuracy is correct / (correct + incorrect); flat outcomes and unavailable data are reported separately. Average directional move reverses the underlying price return for bearish predictions, so positive values indicate movement in the predicted direction; it is not a fee-adjusted trading return. Later, add fees/slippage-adjusted returns, max drawdown and risk-adjusted metrics only when the data volume supports them. Avoid look-ahead bias and do not claim a strategy is profitable from a small sample.

## Phased delivery
- **Core platform (now):** immutable signals, prediction ledger, scheduled evaluation, leaderboard API and UI.
- **Data reliability:** provider backoff/circuit breakers, alternative discovery feeds, cache strategy and operational observability.
- **Product UX:** token discovery, token detail, agent explanations, historical performance and system health.
- **AI enrichment:** optional summaries/classification after deterministic data quality is proven.
- **Monetization:** validate demand before adding paid refresh tiers, longer history or exports.

## Explicit non-goals
No Kubernetes, microservice fleet, external PostgreSQL, paid data API dependency, per-signal LLM calls, token of our own or automated execution in the MVP.
