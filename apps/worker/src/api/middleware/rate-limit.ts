import type { MiddlewareHandler } from 'hono';
import type { WorkerEnv } from '../../env.js';
import { failure } from '../../utils/responses.js';

interface RateWindow {
  count: number;
  expiresAt: number;
}

const windows = new Map<string, RateWindow>();
const LIMIT = 120;
const WINDOW_MS = 60_000;
const MAX_TRACKED_ADDRESSES = 2_000;

export const publicRateLimit: MiddlewareHandler<WorkerEnv> = async (c, next) => {
  const now = Date.now();
  const address = c.req.header('CF-Connecting-IP') ?? 'unknown';
  const current = windows.get(address);

  if (!current || current.expiresAt <= now) {
    windows.set(address, { count: 1, expiresAt: now + WINDOW_MS });
  } else if (current.count >= LIMIT) {
    c.header('Retry-After', String(Math.ceil((current.expiresAt - now) / 1000)));
    return failure(c, 'RATE_LIMITED', 'Request limit exceeded. Try again shortly.', 429);
  } else {
    current.count += 1;
  }

  if (windows.size > MAX_TRACKED_ADDRESSES) {
    for (const [key, value] of windows) {
      if (value.expiresAt <= now) windows.delete(key);
    }

    if (windows.size > MAX_TRACKED_ADDRESSES) {
      const oldestAddress = windows.keys().next().value;
      if (oldestAddress) windows.delete(oldestAddress);
    }
  }

  await next();
};
