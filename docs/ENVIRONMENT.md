# Environment and bindings

## Frontend

| Variable | Required | Purpose |
|---|---:|---|
| VITE_API_BASE_URL | Production: yes | HTTPS origin of the Worker API, e.g. https://agent-arena-api.<your-subdomain>.workers.dev. Empty locally uses the Vite /api proxy. |

Vite variables are embedded into the frontend bundle at build time. Never place secrets in VITE_* variables. Configure VITE_API_BASE_URL in Cloudflare Pages → Settings → Environment variables → Production.

## Worker variables and bindings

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

## Cloudflare native Git builds

No GitHub Actions secrets or workflows are used.

For Pages Git integration, configure VITE_API_BASE_URL as a build environment variable in the Pages project.

For Workers Builds, the default Cloudflare-managed build authentication can be used when connecting the Worker from the Cloudflare dashboard. The build integration needs to read the repository and deploy the Worker into the selected account. Keep runtime configuration in wrangler.toml and Cloudflare Worker Variables & Secrets; build variables are not runtime bindings.

## Local manual deployment

Use Wrangler's interactive login:

~~~sh
npx wrangler login
~~~

For non-interactive local deployment, Wrangler can also read CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID from the shell environment. Do not store these in tracked files.

## Cloudflare API token permissions (manual deploy only)

For a manually supplied token, scope it to the one Cloudflare account and grant only the needed permissions:

- Account → Workers Scripts: Edit
- Account → D1: Edit
- Account → Cloudflare Pages: Edit (only if manually deploying Pages)
- Account → Account Settings: Read if required by the account-scoped tooling

Do not use the global API key.

## Secret handling

- Never commit .env, .dev.vars, API tokens, database credentials, or generated local state.
- Use Cloudflare Secrets for future runtime credentials; none are required by Phase 0.
- Keep all Vite variables public by design.
- Review logs and API responses to ensure secrets are never emitted.
