import { Hono } from 'hono';
import { mintAddressSchema } from '@agent-arena/shared';
import type { WorkerEnv } from '../../env.js';
import { PredictionRepository } from '../../modules/evaluation/repository.js';
import { failure, success } from '../../utils/responses.js';

const performanceRoutes = new Hono<WorkerEnv>();

performanceRoutes.get('/tokens/:mint/predictions', async (c) => {
  const mint = mintAddressSchema.safeParse(c.req.param('mint'));
  if (!mint.success) return failure(c, 'INVALID_MINT_ADDRESS', 'The supplied mint address is invalid.', 400);
  const limit = Number(c.req.query('limit') ?? 50);
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
    return failure(c, 'INVALID_QUERY', 'The prediction limit must be an integer between 1 and 100.', 400);
  }
  const repository = new PredictionRepository(c.env.DB);
  return success(c, await repository.forToken(mint.data, limit));
});
performanceRoutes.get('/performance/leaderboard', async (c) => {
  const raw = c.req.query('horizon');
  const horizon = raw === undefined ? undefined : Number(raw);
  if (horizon !== undefined && ![300, 900, 3600, 14400].includes(horizon)) {
    return failure(c, 'INVALID_QUERY', 'Horizon must be 300, 900, 3600, or 14400 seconds.', 400);
  }
  const repository = new PredictionRepository(c.env.DB);
  return success(c, await repository.leaderboard(horizon));
});
export { performanceRoutes };
