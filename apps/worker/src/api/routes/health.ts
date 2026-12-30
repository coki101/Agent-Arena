import { Hono } from 'hono';
import type { WorkerEnv } from '../../env.js';
import { checkDatabase } from '../../services/database-health.js';
import { failure, success } from '../../utils/responses.js';

const healthRoutes = new Hono<WorkerEnv>();

healthRoutes.get('/health', (c) =>
  success(c, {
    status: 'healthy',
    application: 'agent-arena',
    timestampUtc: new Date().toISOString(),
    runtime: 'cloudflare-workers',
  }),
);

healthRoutes.get('/health/database', async (c) => {
  const result = await checkDatabase(c.env.DB);
  if (result.status !== 'healthy') {
    return failure(c, 'DATABASE_UNAVAILABLE', result.message, 503);
  }
  return success(c, { status: result.status, message: result.message });
});

export { healthRoutes };
