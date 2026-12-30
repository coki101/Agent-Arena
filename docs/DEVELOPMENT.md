# Development

## Requirements

- Node.js 22 (LTS/current supported release)
- npm 10+
- Git
- Wrangler is installed locally through the root workspace dependencies.

## Install

On the first checkout, use npm install if the initial GitHub workflow has not yet generated package-lock.json. The CI workflow bootstraps and commits this lockfile on the first branch push. Once the file exists, prefer the deterministic npm ci command.

Copy .env.example to .env for Vite build-time variables. Wrangler local Worker values can be overridden in apps/worker/.dev.vars; this file is ignored by Git.

## Run locally

Apply the D1 schema and seed the five catalogue entries:

~~~sh
npm run db:migrate:local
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

The Vite development server proxies /api requests to the local Worker. Local D1 state is managed by Wrangler under .wrangler/ and is not committed.

## Root scripts

| Command | Purpose |
|---|---|
| npm run dev | Start frontend and Worker together |
| npm run dev:web | Start Vite only |
| npm run dev:worker | Start Wrangler dev server only |
| npm run build | Build Pages assets and dry-run the Worker bundle |
| npm run build:web | Build React/Vite |
| npm run build:worker | Wrangler Worker dry-run bundle |
| npm test | Run Vitest unit tests |
| npm run test:watch | Run Vitest in watch mode |
| npm run test:e2e | Run Playwright browser tests |
| npm run typecheck | Typecheck shared, Worker, and web projects |
| npm run lint | Run ESLint |
| npm run format | Format tracked source files |
| npm run format:check | Check Prettier formatting |
| npm run db:generate -- add_table | Create the next numbered SQL migration |
| npm run db:migrate:local | Apply local D1 migrations |
| npm run db:migrate:remote | Apply remote D1 migrations |
| npm run db:status | List local unapplied D1 migrations |
| npm run db:seed:local | Run the idempotent local agent seed |
| npm run db:seed:remote | Run the idempotent remote agent seed |
| npm run db:verify:local | Verify all five catalogue rows exist in local D1 |

## Quality checks

Run the checks individually or together:

~~~sh
npm run lint
npm run typecheck
npm test
npm run build
npx playwright install chromium
npm run test:e2e
~~~

The CI workflow also applies migrations to Wrangler's local D1 database and verifies the seeded agents before running application tests. A test is only considered passed when its corresponding command exits successfully.

## Code conventions

- Keep API routes, services, database schema, scheduler, and middleware separate.
- Keep shared contracts in packages/shared.
- Keep all SQL parameterized; do not concatenate request data into SQL.
- Keep provider and agent execution logic out of Phase 0.
- Keep secrets out of .env, .dev.vars, and committed files.
