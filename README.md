# Agent Arena

Agent Arena is a free-tier-first, paper-only Solana market-intelligence project. Five independent agent strategies will eventually publish time-stamped predictions that can be evaluated against recorded market observations. The first release does not connect wallets, execute swaps, or promise returns.

## Current implementation

**Phase 0 — implementation, production deployment, and API/CORS verification are complete on `phase-0-foundation`.** The repository contains the npm monorepo, React/Vite dashboard, Hono Worker API, D1 schema and migrations, Drizzle D1 adapter, Workers AI binding declaration, scheduled execution recorder, application tests, and deployment scripts. The committed lockfile, clean install, lint/type checks, unit tests, local D1 checks, browser tests, production builds, and dependency audit have been verified.

No GitHub Actions workflows are used. Build and deployment automation uses Cloudflare's native Git integrations, with Wrangler scripts available for manual operation. Production D1 migrations and seed have been applied and the Worker has been deployed to `https://agent-arena.agent-arena.workers.dev`. The Pages project `agent-arena-web` is live at `https://agent-arena-web.pages.dev`, using `VITE_API_BASE_URL=https://agent-arena.agent-arena.workers.dev`. The production smoke test was executed from macOS on 31 Dec 2026: 7/7 checks passed, covering API health, D1 health, system status, the five-agent catalogue, version, allowed Pages-origin CORS, and rejection of an unlisted origin. The first scheduled Cron execution and a manual browser check of the published site remain post-deployment checks.

The UI explicitly marks market ingestion, agent execution, and scoring as not implemented.

## Stack

- Web: React, Vite, TypeScript, Tailwind CSS
- API: Cloudflare Workers, Hono, Zod
- Database: Cloudflare D1, Drizzle ORM
- Runtime bindings: D1 and Workers AI (binding only; no inference)
- Scheduling: one daily Cloudflare Cron Trigger
- Quality: Vitest, Playwright, ESLint, Prettier
- Build/deploy: Cloudflare Pages Git integration, Workers Builds, Wrangler
- Package manager: npm Workspaces

## Monorepo

- apps/web: responsive React dashboard hosted on Cloudflare Pages.
- apps/worker: Hono API, D1 access, health checks, scheduled event recorder.
- packages/shared: shared agent catalogue, types, and Zod schemas.
- migrations: versioned SQL migrations for D1.
- docs: architecture, development, deployment, environment, and roadmap.
- scripts: migration creation, D1 verification, and manual Cloudflare deployment utilities.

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
- GET /api/version

API responses use { ok, data|error, meta }. D1 health is only reported as healthy after a prepared SELECT 1 succeeds. Workers AI status reports binding configuration only and never performs inference.

## Product boundaries

Phase 0 does not implement market-data providers, token discovery, prediction generation, autonomous agents, trade execution, or leaderboard metrics. These belong to later roadmap phases. No paid services, paid APIs, GitHub Actions, or Birdeye dependencies are included.

## Documentation

- docs/ARCHITECTURE.md
- docs/DEVELOPMENT.md
- docs/DEPLOYMENT.md
- docs/ENVIRONMENT.md
- docs/ROADMAP.md
