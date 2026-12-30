# Environment and bindings

## Frontend

| Variable | Required | Purpose |
|---|---:|---|
| VITE_API_BASE_URL | Production: yes | Absolute Worker origin, e.g. https://agent-arena-api.<account-subdomain>.workers.dev. Empty locally uses Vite's /api proxy. |

Vite variables are embedded into the frontend bundle at build time. Never place secrets in VITE_* variables.

## Worker variables

Configured in apps/worker/wrangler.toml:

| Name | Type | Purpose |
|---|---|---|
| APP_ENV | Wrangler var | Environment name |
| APP_VERSION | Wrangler var | Application version |
| ALLOWED_ORIGINS | Wrangler var | Comma-separated CORS allowlist |
| DB | D1 binding | Primary database |
| AI | Workers AI binding | Configured only; no inference in Phase 0 |

For a local override, create apps/worker/.dev.vars:

~~~dotenv
APP_ENV=development
APP_VERSION=0.1.0
ALLOWED_ORIGINS=http://localhost:5173,http://127.0.0.1:5173
~~~

Do not commit .dev.vars. It is covered by .gitignore.

## GitHub Actions secrets

Configure these secrets in repository Settings → Secrets and variables → Actions:

| Secret | Purpose |
|---|---|
| CLOUDFLARE_API_TOKEN | Token used by Wrangler for D1, Worker, and Pages deployment |
| CLOUDFLARE_ACCOUNT_ID | Cloudflare account identifier |
| CLOUDFLARE_DATABASE_ID | ID of the created agent-arena-db D1 database |
| CLOUDFLARE_PAGES_PROJECT_NAME | Existing Cloudflare Pages project name |
| VITE_API_BASE_URL | Public origin of the deployed Worker API |

The deploy workflow only runs on main. If any required secret is absent, it reports the missing names and skips production changes.

## Cloudflare API token permissions

Create a scoped token for the target account. The deployment workflow needs:

- Account → Workers Scripts: Edit
- Account → D1: Edit
- Account → Cloudflare Pages: Edit
- Account → Account Settings: Read (for account-scoped tooling where required)

Do not use the global API key. Restrict the token to the one Cloudflare account.

## Secret handling

- Never commit .env, .dev.vars, API tokens, database credentials, or generated local state.
- Use Cloudflare Secrets for future runtime credentials; none are required by Phase 0.
- Keep all Vite variables public by design.
- Review logs and API responses to ensure secrets are never emitted.
