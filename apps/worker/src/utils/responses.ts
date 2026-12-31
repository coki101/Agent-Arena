import type { Context } from 'hono';
import type { WorkerEnv } from '../env.js';

export const apiMeta = (c: Context<WorkerEnv>) => ({
  timestamp: new Date().toISOString(),
  version: c.env.APP_VERSION,
  environment: c.env.APP_ENV,
  requestId: c.get('requestId'),
});

export const success = <T>(c: Context<WorkerEnv>, data: T, status: 200 | 201 = 200) =>
  c.json({ ok: true as const, data, meta: apiMeta(c) }, status);

export const failure = (
  c: Context<WorkerEnv>,
  code: string,
  message: string,
  status: 400 | 404 | 429 | 500 | 503,
) => c.json({ ok: false as const, error: { code, message }, meta: apiMeta(c) }, status);
