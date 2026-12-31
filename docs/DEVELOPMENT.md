# Development

## Requirements

- Node.js 22.23.4 (pinned by .nvmrc)
- npm 10.9.2 (pinned through packageManager in package.json)
- Git
- Wrangler is installed through the root workspace dependencies.

## Install

On the first checkout, run:

~~~sh
npm install
~~~

This generates package-lock.json. Commit the lockfile. Once it exists, use npm ci for subsequent clean and reproducible installs. A repository without a lockfile cannot pass npm ci; do not use npm ci until the lockfile has been generated and committed.

Copy .env.example to .env for Vite build-time variables. Wrangler local Worker values can be overridden in apps/worker/.dev.vars; this file is ignored by Git.

## Run locally

Apply the D1 schema and seed the five catalogue entries:

~~~sh
npm run db:migrate:local
npm run db:seed:local
npm run db:verify:local
~~~

Start the Vite frontend and Worker together:

~~~sh
npm run dev
~~~

- Frontend: http://127.0.0.1:5173
- Worker: http://127.0.0.1:8787
- API health: http://127.0.0.1:8787/api/health
- D1 health: http://127.0.0.1:8787/api/health/database

The Vite server proxies /api requests to the local Worker. Local D1 state is managed by Wrangler under .wrangler/ and is not committed.

## Root scripts

| Command | Purpose |
|---|---|
| npm run dev | Start frontend and Worker together |
| npm run dev:web | Start Vite only |
| npm run dev:worker | Start Wrangler dev server only |
| npm run build | Build Pages assets and dry-run the Worker bundle |
| npm run build:web | Build React/Vite |
| npm run build:worker | Wrangler Worker dry-run bundle |
| npm run check | Run lint, typecheck, unit tests, and build sequentially |
| npm test | Run Vitest unit tests |
| npm run test:watch | Run Vitest in watch mode |
| npm run test:e2e | Run Playwright browser tests |
| npm run typecheck | Typecheck shared, Worker, and web projects |
| npm run lint | Run ESLint |
| npm run format | Format source files |
| npm run format:check | Check Prettier formatting |
| npm run db:create | Create the D1 database using Wrangler |
| npm run db:generate -- add_table | Create the next numbered SQL migration |
| npm run db:migrate:local | Apply local D1 migrations |
| npm run db:migrate:remote | Apply remote D1 migrations |
| npm run db:status | List local unapplied migrations |
| npm run db:status:remote | List remote unapplied migrations |
| npm run db:seed:local | Run the idempotent local agent seed |
| npm run db:seed:remote | Run the idempotent remote agent seed |
| npm run db:verify:local | Verify all five catalogue rows exist in local D1 |
| npm run deploy:worker | Deploy Worker after validating D1 ID configuration |
| npm run deploy:pages | Build and deploy Pages using the required environment variables |

## Quality checks

Run the same checks that should be used before merging:

~~~sh
npm run lint
npm run typecheck
npm test
npm run build
npx playwright install chromium
npm run test:e2e
~~~

Or use npm run check for lint, typecheck, unit tests, and production build. Playwright browser tests run separately because they require a downloaded browser.

A check is only considered passed after its command exits successfully. No GitHub Actions workflow is configured or required.

## Code conventions

- Keep API routes, services, database schema, scheduler, and middleware separate.
- Keep shared contracts in packages/shared.
- Keep all SQL parameterized; do not concatenate request data into SQL.
- Keep provider and agent execution logic out of Phase 0.
- Keep secrets out of .env, .dev.vars, and committed files.
