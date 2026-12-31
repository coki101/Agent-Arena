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

## Runtime version pinning

The repository pins Node.js using .nvmrc and npm using the packageManager field in the root package.json.

- Node.js: 22.23.4
- npm: 10.9.2

Cloudflare Pages and Workers Builds support selecting Node.js through .nvmrc. The version file is in the repository root, which is also the required build root for both projects.

## Cloudflare native Git builds

No GitHub Actions secrets or workflows are used.

For Pages Git integration, configure VITE_API_BASE_URL as a build environment variable in the Pages project.

For Workers Builds, the default Cloudflare-managed build authentication can be used when connecting the Worker from the Cloudflare dashboard. The build integration needs to read the repository and deploy the Worker into the selected account. Keep runtime configuration in wrangler.toml and Cloudflare Worker Variables & Secrets; build variables are not runtime bindings.

## Free-plan operating limits

The values below reflect Cloudflare's published Free-plan documentation checked on 30 December 2026. They are account/service quotas, not guaranteed capacity for every workload. Monitor usage in the Cloudflare dashboard.

| Service | Free-plan allowance relevant to Agent Arena |
|---|---|
| Workers | 100,000 requests per day across the account; 10 ms CPU per request; 50 subrequests per invocation |
| D1 | 5 million rows read per day; 100,000 rows written per day; 500 MB maximum per database; 5 GB storage total across the account |
| Cron Triggers | 5 triggers per account; this project uses one daily trigger |
| Workers AI | 10,000 Neurons per day for eligible models; Phase 0 does not run inference |
| Workers Builds | 3,000 build minutes per month; one concurrent build |
| Pages Git builds | 500 builds per month; one concurrent build |

D1 free daily row limits are enforced: when an account exceeds the daily read or write limit, D1 queries fail until the daily reset. Keep scans indexed and avoid polling D1 on every browser render. Workers Free request and CPU limits are also enforced; design the application to return an explicit unavailable/degraded state rather than attempting to bypass quota limits.

Official sources:
- Workers plan limits: https://developers.cloudflare.com/workers/platform/limits/
- D1 pricing and Free usage: https://developers.cloudflare.com/d1/platform/pricing/
- D1 limits: https://developers.cloudflare.com/d1/platform/limits/
- Workers AI pricing and Free Neurons: https://developers.cloudflare.com/workers-ai/platform/pricing/
- Workers Builds limits: https://developers.cloudflare.com/workers/ci-cd/builds/limits-and-pricing/
- Pages build limits: https://developers.cloudflare.com/pages/platform/limits/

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
