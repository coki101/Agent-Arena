# Deployment

## Resource setup

Create the following resources in the same Cloudflare account:

1. D1 database named agent-arena-db.
2. Cloudflare Pages project for the frontend (connect the Git repository or use Wrangler direct deploy).
3. Enable Workers & Pages for the account. The Worker uses the workers.dev route by default.

Create D1 from the repository root:

~~~sh
npx wrangler d1 create agent-arena-db --config apps/worker/wrangler.toml
~~~

Copy the returned database UUID into apps/worker/wrangler.toml, replacing the all-zero placeholder. Commit that non-secret resource ID. D1 database IDs are identifiers, not credentials.

Apply schema and seed:

~~~sh
npm run db:migrate:remote
npm run db:seed:remote
~~~

The migration is safe to apply through Wrangler's D1 migration history. The seed is idempotent.

## Worker deployment

~~~sh
npx wrangler deploy --config apps/worker/wrangler.toml
~~~

After deployment, note the Worker URL. It is used as the frontend VITE_API_BASE_URL.

Verify:

~~~sh
curl https://<worker-host>/api/health
curl https://<worker-host>/api/health/database
curl https://<worker-host>/api/system/status
curl https://<worker-host>/api/agents
~~~

The database endpoint must return a non-2xx response if D1 cannot answer the prepared health query.

## Pages deployment

Create the Pages project in the Cloudflare dashboard before the first automated deploy. Build with the Worker API URL:

~~~sh
VITE_API_BASE_URL=https://<worker-host> npm run build:web
npx wrangler pages deploy apps/web/dist --project-name=<pages-project-name> --branch=main
~~~

Set ALLOWED_ORIGINS in apps/worker/wrangler.toml to the Pages production origin (and any intentional custom domain). The workflow derives the standard https://<project-name>.pages.dev origin from CLOUDFLARE_PAGES_PROJECT_NAME.

## GitHub Actions deployment

Add the secrets listed in ENVIRONMENT.md. The workflow:

1. Runs only for pushes to main or manual dispatch.
2. Skips safely and reports missing secrets if deployment configuration is incomplete.
3. Replaces the D1 placeholder with CLOUDFLARE_DATABASE_ID.
4. Applies remote migrations and idempotent seed.
5. Deploys the Worker.
6. Builds and deploys Cloudflare Pages.

No production deployment can be verified until the Cloudflare resources and secrets exist and the workflow succeeds. A successful CI run alone does not mean production is deployed.

## Rollback

- Worker: deploy the previous known-good commit using Wrangler or re-run the workflow from that commit.
- Pages: select the previous deployment in the Cloudflare Pages dashboard.
- D1: do not roll back by deleting tables manually. Create a forward migration to repair schema/data. Back up or export production data before any destructive operation.

## Cron

The configured Cron Trigger runs once daily at 03:00 UTC. It records execution metadata only. You can inspect the event and system_metadata.last_scheduler_execution_at after the first scheduled invocation. The first scheduled run is not immediate after deployment.
