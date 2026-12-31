import type { MiddlewareHandler } from 'hono';
import type { WorkerEnv } from '../../env.js';
import { log } from '../../utils/logger.js';

export const requestLogging: MiddlewareHandler<WorkerEnv> = async (c, next) => {
  const startedAt = Date.now();
  const requestId = crypto.randomUUID();
  c.set('requestId', requestId);

  try {
    await next();
  } finally {
    log({
      level: c.res.status >= 500 ? 'error' : 'info',
      message: 'request completed',
      requestId,
      method: c.req.method,
      path: new URL(c.req.url).pathname,
      status: c.res.status,
      durationMs: Date.now() - startedAt,
    });
  }
};
