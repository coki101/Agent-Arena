import { Hono } from 'hono';
import { cors } from 'hono/cors';
import type { WorkerEnv } from './env.js';
import { agentsRoutes } from './api/routes/agents.js';
import { healthRoutes } from './api/routes/health.js';
import { systemRoutes } from './api/routes/system.js';
import { versionRoutes } from './api/routes/version.js';
import { dataRoutes } from './api/routes/data.js';
import { performanceRoutes } from './api/routes/performance.js';
import { handleError } from './api/middleware/errors.js';
import { requestLogging } from './api/middleware/logging.js';
import { publicRateLimit } from './api/middleware/rate-limit.js';
import { scheduledHandler } from './scheduler/index.js';
import { failure } from './utils/responses.js';

export const app = new Hono<WorkerEnv>();

app.use('*', requestLogging);
app.use(
  '/api/*',
  cors({
    origin: (origin, c) => {
      const allowlist = c.env.ALLOWED_ORIGINS.split(',').map((item: string) => item.trim());
      return allowlist.includes(origin) ? origin : '';
    },
    allowMethods: ['GET', 'OPTIONS'],
    allowHeaders: ['Content-Type'],
    maxAge: 600,
  }),
);
app.use('/api/*', publicRateLimit);

app.route('/api', healthRoutes);
app.route('/api', agentsRoutes);
app.route('/api', systemRoutes);
app.route('/api', versionRoutes);
app.route('/api', dataRoutes);
app.route('/api', performanceRoutes);

app.notFound((c) => failure(c, 'NOT_FOUND', 'The requested endpoint does not exist.', 404));
app.onError(handleError);

export default {
  fetch(request: Request, env: WorkerEnv['Bindings'], ctx: ExecutionContext) {
    return app.fetch(request, env, ctx);
  },
  scheduled(controller: ScheduledController, env: WorkerEnv['Bindings'], ctx: ExecutionContext) {
    ctx.waitUntil(scheduledHandler(controller, env));
  },
};
