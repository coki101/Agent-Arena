import { Hono } from 'hono';
import { AGENT_CATALOG, agentSchema } from '@agent-arena/shared';
import type { WorkerEnv } from '../../env.js';
import { success } from '../../utils/responses.js';

const agentsRoutes = new Hono<WorkerEnv>();

agentsRoutes.get('/agents', (c) => {
  const agents = agentSchema.array().parse(AGENT_CATALOG);
  return success(c, agents);
});

export { agentsRoutes };
