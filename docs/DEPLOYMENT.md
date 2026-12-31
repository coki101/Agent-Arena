# Deployment

## Recommended free deployment path

Use Cloudflare's own Git integrations. Do not configure GitHub Actions or another third-party CI runner.

Cloudflare currently offers Workers Builds on its Free plan with a monthly build-minute allowance, and Pages Free includes up to 500 builds per month. Limits and quotas can change; check the current Cloudflare documentation before increasing build frequency.

- Workers Builds limits: https://developers.cloudflare.com/workers/ci-cd/builds/limits-and-pricing/
- Workers Git integration: https://developers.cloudflare.com/workers/ci-cd/builds/git-integration/
- Pages Git integration and limits: https://developers.cloudflare.com/pages/configuration/git-integration/
- Pages limits: https://developers.cloudflare.com/pages/platform/limits/

The native integrations perform the build/deploy on Cloudflare. GitHub is only the Git hosting provider; GitHub Actions workflows are not used in this repository.

## 1. Create the D1 database

Authenticate Wrangler locally:

~~~sh
npx wrangler login
~~~

Create the database:

~~~sh
npm run db:create
~~~

Wrangler prints a database UUID. Copy it into apps/worker/wrangler.toml, replacing the all-zero placeholder. Commit that resource ID; it is an identifier, not a credential.

Apply schema and seed to production D1:

~~~sh
npm run db:migrate:remote
npm run db:seed:remote
~~~

Confirm migrations:

~~~sh
npx wrangler d1 migrations list agent-arena-db --remote --config apps/worker/wrangler.toml
~~~

## 2. Deploy the Worker

The Worker name in the Cloudflare dashboard must be agent-arena, matching wrangler.toml.

Manual first deployment:

~~~sh
npm run deploy:worker
~~~

Wrangler deploys the Hono Worker. Note the assigned workers.dev URL, for example https://agent-arena.agent-arena.workers.dev.

Verify the API:

~~~sh
curl https://<worker-host>/api/health
curl https://<worker-host>/api/health/database
curl https://<worker-host>/api/system/status
curl https://<worker-host>/api/agents
curl https://<worker-host>/api/version
~~~

The database endpoint must return a non-2xx response if D1 cannot answer the prepared health query.

### Connect Workers Builds (native Git deployment)

In the Cloudflare Dashboard:

1. Open Workers & Pages and select the agent-arena Worker.
2. Open Settings → Builds → Connect.
3. Connect the GitHub account and select coki101/Agent-Arena.
4. Set the production branch to `phase-0-foundation` for the initial Phase 0 rollout. After the Phase 0 PR is merged, switch this to `main`.
5. Set the root directory to / (repository root). The root is needed because npm Workspaces and packages/shared are at the repository root.
6. Set the build command to: `npm run check` (Cloudflare installs root workspace dependencies from `package-lock.json` before running this command).
7. Set the deploy command to: `npm run db:migrate:remote && npm run db:seed:remote && npx wrangler deploy --config apps/worker/wrangler.toml`.
8. Ensure Node.js uses the version pinned in the repository's .nvmrc and the Wrangler config path is the repository-root-relative path shown above. Save and run a build.

Workers Builds uses the Wrangler version set in the root package.json. It runs the build command first and then the deploy command. Do not put wrangler deploy in the build command, or the Worker may deploy twice.

The existing Worker connected to Builds is named `agent-arena`; keep this name aligned with `apps/worker/wrangler.toml` to avoid deploying a second script. Disable Worker Previews until a separate preview D1 database and variables are configured. The Phase 0 branch is temporarily the production branch; switch to `main` after merging the Phase 0 PR.

## 3. Deploy Cloudflare Pages

In the Cloudflare Dashboard:

1. Open Workers & Pages → Create application → Pages → Connect to Git.
2. Connect `coki101/Agent-Arena` and name the Pages project `agent-arena-web`.
3. Set the production branch to `phase-0-foundation` for the initial Phase 0 rollout; switch to `main` after the Phase 0 PR is merged.
4. Set the root directory to / (repository root).
5. Set the build command to: `npm run build:web` (Cloudflare installs dependencies from the root lockfile before running it).
6. Set the build output directory to: apps/web/dist
7. Set Node.js to the version pinned in the repository's .nvmrc.
8. Set the build environment variable VITE_API_BASE_URL to the Worker HTTPS origin from the previous step.
9. Save and deploy.

Set `VITE_API_BASE_URL` to `https://agent-arena.agent-arena.workers.dev`. The Worker CORS allowlist is configured for `https://agent-arena-web.pages.dev`. Cloudflare installs npm workspace dependencies from the root lockfile before running the build command. Do not set apps/web as the root directory, because that would hide the shared workspace and root dependency configuration.

Set the Worker's ALLOWED_ORIGINS variable in wrangler.toml to the exact Pages origin, such as https://<pages-project>.pages.dev, then redeploy the Worker. Add a custom domain origin only when it is actually configured.

## 4. Manual Pages deployment alternative

After Wrangler is authenticated, the following commands deploy Pages without Git integration:

~~~sh
CLOUDFLARE_PAGES_PROJECT_NAME=agent-arena-web \
VITE_API_BASE_URL=https://<worker-host> \
npm run deploy:pages
~~~

The script builds the frontend and then uploads apps/web/dist. It fails early when either required variable is missing.

## 5. Runtime verification checklist

From the repository root, run the production smoke test:

~~~sh
node scripts/smoke-test-production.mjs
~~~

It checks the five public API endpoints, confirms the five seeded agents, and verifies that CORS permits the Pages origin while rejecting an unlisted origin. Override `API_BASE_URL` or `PAGES_ORIGIN` when testing a different deployment. The owner executed it from macOS on 31 Dec 2026 and confirmed **7/7 checks passed**.

- [x] GET /api/health returns HTTP 200.
- [x] GET /api/health/database returns HTTP 200 and confirms the real D1 query.
- [x] GET /api/system/status reports the environment and separate API, D1, and Workers AI binding state.
- [x] GET /api/agents returns exactly five pending catalogue entries.
- [ ] Manually open the production Pages dashboard and confirm all five routes render correctly.
- [x] The Worker CORS preflight allows the Pages origin and rejects an unlisted origin.
- [x] The scheduled trigger appears in Worker settings.
- [ ] Confirm its first execution is recorded after the next 03:00 UTC run.

Production deployment, API health, D1 health, agent catalogue, version, and CORS checks were verified against the actual Cloudflare account. The manual production UI check and first scheduled Cron record are still outstanding.

## Rollback

- Worker: select a prior deployment/version in the Worker dashboard or deploy a known-good commit using Wrangler.
- Pages: select the previous deployment in the Cloudflare Pages dashboard.
- D1: do not roll back by deleting tables manually. Create a forward migration to repair schema/data. Back up or export production data before destructive operations.

## Cron

The configured Cron Trigger runs once daily at 03:00 UTC. It records execution metadata only. Inspect system_events and system_metadata.last_scheduler_execution_at after the first scheduled invocation. The first scheduled run is not immediate after deployment.
