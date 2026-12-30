import { Hono } from 'hono';
import { systemStatusSchema } from '@agent-arena/shared';
import type { WorkerEnv } from '../../env.js';
import { checkDatabase } from '../../services/database-health.js';
import { success } from '../../utils/responses.js';

const systemRoutes = new Hono<WorkerEnv>();

systemRoutes.get('/system/status', async (c) => {
  const checkedAt = new Date().toISOString();
  const database = await checkDatabase(c.env.DB);
  const status = {
    status: database.status === 'healthy' ? 'healthy' : 'degraded',
    api: {
      status: 'healthy',
      message: 'The API Worker is responding.',
    },
    database: {
      status: database.status,
      message: database.message,
    },
    workersAI: {
      configured: Boolean(c.env.AI),
      inferenceChecked: false,
    },
    environment: c.env.APP_ENV,
    lastCheckedAt: checkedAt,
  } as const;

  return success(c, systemStatusSchema.parse(status));
});

export { systemRoutes };
