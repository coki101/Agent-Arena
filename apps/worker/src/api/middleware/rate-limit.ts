import type { MiddlewareHandler } from 'hono';
import type { WorkerEnv } from '../../env.js';
import { MarketDataRepository } from '../../modules/market-data/repository.js';
import { failure } from '../../utils/responses.js';

const LIMIT_PER_MINUTE = 120;

const hashClient = async (value: string): Promise<string> => {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return [...new Uint8Array(digest)]
    .slice(0, 16)
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
};

export const publicRateLimit: MiddlewareHandler<WorkerEnv> = async (c, next) => {
  const clientAddress = c.req.header('CF-Connecting-IP') ?? 'unknown';
  const clientHash = await hashClient(clientAddress);

  try {
    const repository = new MarketDataRepository(c.env.DB);
    const allowed = await repository.incrementApiRateLimit(clientHash, 'public-api', LIMIT_PER_MINUTE);
    if (!allowed) {
      c.header('Retry-After', '60');
      return failure(c, 'RATE_LIMITED', 'Request limit exceeded. Try again shortly.', 429);
    }
  } catch {
    // Keep health endpoints reachable during database degradation; D1 health reports the failure.
    c.header('X-Rate-Limit-Degraded', 'true');
  }

  await next();
};
