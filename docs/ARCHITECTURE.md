# Architecture

## Phase 0 runtime topology

The foundation has two deployables and one database:

1. Cloudflare Pages serves the static React/Vite application in apps/web.
2. Cloudflare Workers runs the Hono API and scheduled handler in apps/worker.
3. Cloudflare D1 stores system metadata, the agent catalogue, and system events.

The frontend uses VITE_API_BASE_URL for the Worker origin. In local development Vite proxies /api to the Wrangler server. In production the Pages build must receive the Worker URL as a build-time variable.

## Monorepo boundaries

~~~text
apps/
  web/                 React + Vite dashboard
  worker/              Hono API, D1, scheduler
packages/
  shared/              types, zod schemas, static catalogue
migrations/            Wrangler-compatible top-level SQL files
scripts/               migration, database verification, deploy utilities
docs/                  architecture, development, deployment, environment
~~~

The shared package contains five initial agent definitions and the types/schemas used by the API and frontend. It does not contain strategy execution.

## Worker API

The Hono application mounts API routes under /api:

- api/routes/health.ts: API and D1 checks.
- api/routes/system.ts: aggregate infrastructure state.
- api/routes/agents.ts: static agent catalogue.
- api/routes/version.ts: application version.
- api/middleware: request logging, CORS, error handling, and best-effort public request limiting.
- services/database-health.ts: prepared D1 health query.
- database: Drizzle schema and D1 client.
- scheduler: scheduled execution recorder.

All successful and failed responses follow a common JSON envelope with metadata and a request ID. Internal errors are logged in structured form; stack traces are not returned to clients.

The request limiter currently uses in-memory counters scoped to a Worker isolate. It is a basic abuse-control layer, not a globally consistent quota or a replacement for Cloudflare edge security controls.

## D1 model

The first migration creates only the three Phase 0 tables:

- system_metadata: key/value system state, including the last scheduled run.
- agents: five catalogue entries and their initial pending state.
- system_events: operational events.

Indexes and constraints are defined in the SQL migration. The separate seed uses ON CONFLICT DO NOTHING, so re-running it does not overwrite status or strategy-version values. There are no foreign keys because these initial tables do not yet have relational dependencies.

Drizzle ORM uses the native drizzle-orm/d1 adapter for runtime queries. Wrangler's native SQL migration runner remains the source of truth for applying top-level migration files. The seed is deliberately stored in scripts/, not migrations/, so Wrangler does not treat it as a migration.

## Workers AI and scheduler

Wrangler declares an AI binding. The API reports whether that binding exists; it does not invoke a model or claim inference availability. The application remains operational when the binding is not configured.

The daily Cron Trigger invokes scheduled(). Its only task is to insert an idempotent scheduler event and update last_scheduler_execution_at. The scheduled timestamp forms part of the unique event key. It does not fetch external data, run agents, create predictions, or call Workers AI.

## Frontend

The web app is a responsive dark research console with five routes: Dashboard, Agents, Discover, Leaderboard, and System Status. The dashboard polls /api/system/status every 30 seconds. Discover and Leaderboard are explicit empty states until their future data pipelines exist.

The small client-side router uses the History API and keeps Pages hosting static; Pages fallback serves index.html for SPA paths.

## Build and deployment

The project does not use GitHub Actions. Cloudflare native Git integrations are the deployment mechanism:

- Pages Git integration builds apps/web/dist from the repository root.
- Workers Builds connects the API Worker to the same repository and invokes Wrangler for deployment.
- Wrangler scripts provide manual local checks and deployments when needed.

Both Cloudflare integrations have free-plan quotas. They are separate from Workers runtime quotas and should be monitored in the Cloudflare dashboard.

## Later phases (not implemented)

- Phase 1: bounded provider adapters, normalized market observations, caching, rate budgets, and D1 persistence.
- Phase 2: deterministic agent strategies running against a frozen shared input.
- Phase 3: immutable predictions and horizon-based evaluation.
- Phase 4: token detail, actual discovery data, and measured leaderboards.
- Later: optional Workers AI enrichment, never a dependency for core calculations.

No paid services, Birdeye, wallet custody, signing, or trade execution are part of the Phase 0 implementation.


## Phase 1 market-data boundary

The market-data module is a vertical feature layer under `apps/worker/src/modules/market-data`. Provider clients perform HTTP only, provider schemas validate external payloads, normalizers convert them to shared domain types, quality rules mark missing/stale/conflicted values, and `MarketDataRepository` persists them through prepared D1 statements. The ingestion orchestrator coordinates stage locks and provider clients; Hono route handlers only read persisted records. Cron is the sole production ingestion trigger. React uses shared response types through `apps/web/src/lib/api.ts`.

Provider state and quota counters are stored in D1, not Worker isolate memory. No market-data secrets are bundled into the frontend build.
