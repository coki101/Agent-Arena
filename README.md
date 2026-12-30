# Agent Arena

Agent Arena is a free-tier-first, paper-only Solana market-intelligence project. Five independent agent strategies will eventually publish time-stamped predictions that can be evaluated against recorded market observations. The first release does not connect wallets, execute swaps, or promise returns.

## Current implementation

**Phase 0 — foundation implementation is in progress.** The repository now contains the monorepo application layout, a React/Vite dashboard, a Hono Worker API, D1 schema and migrations, Drizzle D1 access, Workers AI binding configuration, a scheduled recorder, automated tests, and deployment workflows.

Remote Cloudflare resources, GitHub secrets, a generated npm lockfile, and execution of CI still need to be verified before Phase 0 can be called complete. The UI explicitly marks market ingestion, agent execution, and scoring as not implemented.

## Stack

- Web: React, Vite, TypeScript, Tailwind CSS
- API: Cloudflare Workers, Hono, Zod
- Database: Cloudflare D1, Drizzle ORM
- Runtime bindings: D1 and Workers AI (binding only; no inference)
- Scheduling: one daily Cloudflare Cron Trigger
- Quality: Vitest, Playwright, ESLint, Prettier
- CI/CD: GitHub Actions, Wrangler
- Package manager: npm Workspaces

## Monorepo

- apps/web: responsive React dashboard hosted on Cloudflare Pages.
- apps/worker: Hono API, D1 access, health checks, scheduled event recorder.
- packages/shared: shared agent catalogue, types, and Zod schemas.
- migrations: versioned SQL migrations for D1.
- docs: architecture, development, deployment, environment, and roadmap.
- scripts: migration creation and local D1 verification utilities.

## Quick start

Requirements: Node.js 22 and npm 10 or later.

1. Install dependencies with npm install on a first local checkout if no package-lock.json has been generated yet. The initial CI branch push bootstraps and commits the npm lockfile. Once it exists, use npm ci.
2. Copy .env.example to .env for frontend build-time settings. For Wrangler local Worker overrides, use apps/worker/.dev.vars (never commit it).
3. Apply the local D1 migration: npm run db:migrate:local.
4. Start both applications: npm run dev.
5. Open the Vite URL at http://127.0.0.1:5173. The Worker API runs at http://127.0.0.1:8787.

Detailed steps and the full command list are in docs/DEVELOPMENT.md.

## API

- GET /api/health
- GET /api/health/database
- GET /api/system/status
- GET /api/agents
- GET /api/version

API responses use { ok, data|error, meta }. D1 health is only reported as healthy after a prepared SELECT 1 succeeds. Workers AI status reports binding configuration only and never performs inference.

## Product boundaries

Phase 0 does not implement market-data providers, token discovery, prediction generation, autonomous agents, trade execution, or leaderboard metrics. These belong to later roadmap phases. No paid services, paid APIs, or Birdeye dependencies are included.

## Documentation

- docs/ARCHITECTURE.md
- docs/DEVELOPMENT.md
- docs/DEPLOYMENT.md
- docs/ENVIRONMENT.md
- docs/ROADMAP.md
