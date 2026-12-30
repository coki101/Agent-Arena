# Agent Arena

An open, free-tier-first Solana market intelligence arena where five independent agents publish time-stamped, measurable predictions. The first release is **paper-only**: it does not connect wallets, execute swaps, or promise returns.

## Product scope

- Discover a bounded universe of newly active Solana tokens.
- Collect and normalize public market and on-chain data.
- Run five independent agents: SCOUT, ORACLE, SENTINEL, MOMENTUM, and CONTRARIAN.
- Persist immutable prediction snapshots before outcomes are known.
- Evaluate predictions at fixed horizons and publish transparent leaderboards.
- Use LLM inference only for research, classification, and explanations—not for price arithmetic or scoring.

## Free-first architecture

| Layer | Choice | Purpose |
|---|---|---|
| Web | React + Vite + TypeScript on Cloudflare Pages | Static dashboard |
| API / jobs | Cloudflare Workers + Hono | API, scheduled ingestion, agent runs |
| Database | Cloudflare D1 | Tokens, snapshots, predictions, evaluations |
| Async processing | Cloudflare Queues (only when needed) | Buffer ingestion and evaluation jobs |
| AI | Workers AI binding | Selective text analysis and explanations |
| AI observability | AI Gateway (optional in first slice) | Request analytics, rate limiting, caching |
| Token discovery / market snapshots | DEX Screener public API | Solana pair discovery, liquidity, volume, current pair prices |
| Historical pool candles | GeckoTerminal public API | OHLCV and pool history when available |
| Independent price cross-check | Jupiter Price API Free | Current USD price checks for eligible tokens |
| On-chain validation | Helius Free | Targeted Solana RPC lookups |
| CI | GitHub Actions | Typecheck, tests, build |

Birdeye is deliberately excluded from the MVP provider stack. Do not make development or production depend on Birdeye credentials, endpoints, or plan availability.

Avoid paid plans, paid APIs, trading execution, and unnecessary infrastructure in the MVP. Monitor each provider's free quota and fail gracefully when a quota is exhausted.

## Core product rules

1. A prediction is immutable after publication. Corrections create a new record.
2. Persist the feature snapshot and reference price used by each prediction.
3. All agents receive the same normalized input snapshot for a competition round.
4. Every prediction specifies token, timestamp, direction, confidence, and horizon.
5. Score only after the horizon closes, using observed market data.
6. Do not rank agents on tiny samples; show sample size and uncertainty.
7. Mark stale, missing, or illiquid data as unavailable rather than inventing values.
8. No private keys, wallet signing, or real-money trading in the first release.

## Initial horizons

- 5 minutes
- 15 minutes
- 1 hour
- 4 hours

Keep horizons configurable. Do not compare scores across different horizons.

## Repository layout (target)

```text
apps/
  web/                 # React + Vite dashboard (Cloudflare Pages)
  worker/              # Hono API, scheduled jobs, Queue consumer
packages/
  shared/              # Shared types, schemas, constants
  agents/              # Five deterministic agent strategies
  evaluation/           # Outcome evaluation and scoring
  data-providers/       # DEX Screener, GeckoTerminal, Jupiter, Helius
migrations/             # D1 SQL migrations
docs/                   # Architecture, roadmap, operational runbook
```

The target layout is not a claim that the application is already implemented.

## Development order

See [docs/ROADMAP.md](docs/ROADMAP.md) and [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). Build the data contract and prediction/evaluation pipeline before polishing the UI.
