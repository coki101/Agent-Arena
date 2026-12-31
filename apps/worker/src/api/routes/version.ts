import { Hono } from 'hono';
import type { WorkerEnv } from '../../env.js';
import { success } from '../../utils/responses.js';

const versionRoutes = new Hono<WorkerEnv>();

versionRoutes.get('/version', (c) =>
  success(c, {
    application: 'agent-arena',
    version: c.env.APP_VERSION,
    environment: c.env.APP_ENV,
  }),
);

export { versionRoutes };
