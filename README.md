# Agent Arena

Agent Arena is a free-tier-first, paper-only Solana market-intelligence platform. It combines synthetic market scenarios, five deterministic agent strategies, explainable signals and a dashboard. No wallet connection, swap execution or real-money trading is enabled.

## Current implementation

**Canonical development and release branch: `main`.** The repository contains the React/Vite dashboard, Hono Worker API, D1 schema and migrations, deterministic agent engine, market-data simulation, and deployment scripts. The web application now consumes synthetic market and agent-signal endpoints; all simulated values are explicitly labelled. Build and runtime verification must be recorded against each release commit.

Phase 0 build and deployment automation uses Cloudflare's native Git integrations, with Wrangler scripts available for manual operation. Phase 1 market-data ingestion and Phase 2 deterministic agent execution are developed together on the release branch. The release uses Cloudflare-native Builds and Pages deployments; it does not depend on GitHub Actions runners. Production D1 migrations and seed have been applied and the Worker has been deployed to `https://agent-arena.agent-arena.workers.dev`. The Pages project `agent-arena-web` is live at `https://agent-arena-web.pages.dev`, using `VITE_API_BASE_URL=https://agent-arena.agent-arena.workers.dev`. The production smoke test was executed from macOS on 31 Dec 2026: 7/7 checks passed, covering API health, D1 health, system status, the five-agent catalogue, version, allowed Pages-origin CORS, and rejection of an unlisted origin. The first scheduled Cron execution and a manual browser check of the published site remain post-deployment checks.

`main` is configured as the Cloudflare Pages production branch. External market-data ingestion remains disabled while the simulation-first product is completed; synthetic simulation endpoints do not consume third-party API quotas. The production Worker remains on the previously verified baseline until the updated simulation API is deployed and smoke-tested. D1 migrations are not applied as part of the web release.


## Market data providers

Provider adapters are present for DEX Screener, GeckoTerminal, Jupiter and optional Helius validation. They remain inactive in production while the simulation-first experience is being built. Do not enable scheduled ingestion or apply new D1 migrations until the release is explicitly validated.

Provider scope: DEX Screener profiles/boosts and pair batches, GeckoTerminal new/trending pools and native OHLCV, Jupiter Price V3 cross-checks, and optional Helius SPL Token/Token-2022 mint validation. Snapshots preserve per-provider source observations, on-chain validation and schema version `1.0`. Primary-pool selection requires a positive price observation and sufficiently recent liquidity for that exact token/pool.

The implementation uses bounded discovery, provider budgets, request caching, limited OHLCV collection and additive D1 migrations. The five deterministic agents evaluate only frozen snapshots with a primary pool, usable price and minimum liquidity; low-quality inputs force abstention. Each stored signal records its snapshot, strategy version, score, confidence and reason codes. The production release still needs the additive migrations and a successful Cloudflare-native build/deployment; provider quotas and Worker CPU usage must be monitored after activation.

## Stack

- Web: React, Vite, TypeScript, Tailwind CSS
- API: Cloudflare Workers, Hono, Zod
- Database: Cloudflare D1, Drizzle ORM
- Runtime bindings: D1 and Workers AI (binding only; no inference)
- Scheduling: Phase 0 daily execution recorder; Phase 1 draft adds staggered market-data Cron stages
- Quality: Vitest, Playwright, ESLint, Prettier
- Build/deploy: Cloudflare Pages Git integration, Workers Builds, Wrangler
- Package manager: npm Workspaces

## Monorepo

- apps/web: responsive React dashboard hosted on Cloudflare Pages.
- apps/worker: Hono API, D1 access, health checks, scheduled event recorder, and the Phase 1 draft market-data provider/ingestion modules.
- packages/shared: shared agent catalogue, types, and Zod schemas.
- migrations: versioned SQL migrations for D1.
- docs: architecture, development, deployment, environment, data providers, ingestion, data quality, database, operations, and roadmap.
- scripts: migration creation, D1 verification, manual Cloudflare deployment utilities, and low-volume provider connectivity checks.

## Quick start

Requirements: Node.js 22.23.4 (pinned in .nvmrc) and npm 10.9.2.

1. Clone the repository and install dependencies with `npm ci` from the committed lockfile.
2. Copy .env.example to .env for frontend build-time settings. For Wrangler local Worker overrides, use apps/worker/.dev.vars (never commit it).
3. Apply the local D1 migration and seed: npm run db:migrate:local, then npm run db:seed:local.
4. Start both applications: npm run dev.
5. Open http://127.0.0.1:5173. The Worker API runs at http://127.0.0.1:8787.

Detailed steps are in docs/DEVELOPMENT.md.

## API

- GET /api/health
- GET /api/health/database
- GET /api/system/status
- GET /api/agents
- GET /api/agents/signals/latest
- GET /api/tokens/:mint/signals?limit=25
- GET /api/version
- GET /api/simulation/market?scenario=bull|bear|volatile|sideways&seed=42&points=48 — synthetic market feed, explicitly labelled as simulated.
- GET /api/simulation/agents?scenario=bull|bear|volatile|sideways&seed=42&points=48 — runs the five deterministic strategies against synthetic snapshots without external API calls or D1 writes.

Phase 1 draft routes (available only after the Phase 1 branch is deployed):
- GET /api/data/providers
- GET /api/data/ingestion-runs
- GET /api/tokens
- GET /api/tokens/:mint
- GET /api/tokens/:mint/observations
- GET /api/tokens/:mint/snapshots?limit=20&offset=0 — paginated frozen snapshot history, newest first.
- GET /api/pools/:address/ohlcv

API responses use { ok, data|error, meta }. D1 health is only reported as healthy after a prepared SELECT 1 succeeds. Workers AI status reports binding configuration only and never performs inference.

## Product boundaries

Agent Arena is paper-only. Simulation results are not live market data, investment advice or evidence of predictive performance. No paid Cloudflare services, paid market-data APIs or Birdeye dependency is required for the simulation-first release.

## Documentation

- docs/ARCHITECTURE.md
- docs/DEVELOPMENT.md
- docs/DEPLOYMENT.md
- docs/ENVIRONMENT.md
- docs/ROADMAP.md
