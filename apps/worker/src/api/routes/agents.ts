import { Hono } from 'hono';
import { AGENT_CATALOG, agentSchema, mintAddressSchema } from '@agent-arena/shared';
import type { WorkerEnv } from '../../env.js';
import { AgentSignalRepository } from '../../modules/agents/repository.js';
import { failure, success } from '../../utils/responses.js';

const agentsRoutes = new Hono<WorkerEnv>();
agentsRoutes.get('/agents', (c) => success(c, agentSchema.array().parse(AGENT_CATALOG)));
agentsRoutes.get('/agents/signals/latest', async (c) => {
  const repository = new AgentSignalRepository(c.env.DB);
  return success(c, await repository.latestByAgent());
});
agentsRoutes.get('/tokens/:mint/signals', async (c) => {
  const mint = mintAddressSchema.safeParse(c.req.param('mint'));
  if (!mint.success) return failure(c, 'INVALID_MINT_ADDRESS', 'The supplied mint address is invalid.', 400);
  const limit = Number(c.req.query('limit') ?? 25);
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
    return failure(c, 'INVALID_QUERY', 'The signal limit must be an integer between 1 and 100.', 400);
  }
  const repository = new AgentSignalRepository(c.env.DB);
  return success(c, await repository.forToken(mint.data, limit));
});
export { agentsRoutes };
