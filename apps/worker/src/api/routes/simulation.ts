import { Hono } from 'hono';
import { z } from 'zod';
import type { WorkerEnv } from '../../env.js';
import { createSimulatedMarket } from '../../modules/market-data/simulation.js';
import { runAgentStrategies } from '../../modules/agents/engine.js';
import { failure, success } from '../../utils/responses.js';

const querySchema = z.object({
  scenario: z.enum(['bull', 'bear', 'volatile', 'sideways']).default('sideways'),
  seed: z.coerce.number().int().min(0).max(2_147_483_647).default(42),
  points: z.coerce.number().int().min(2).max(96).default(48),
});

const simulationRoutes = new Hono<WorkerEnv>();

simulationRoutes.get('/simulation/market', (c) => {
  const query = querySchema.safeParse(c.req.query());
  if (!query.success) return failure(c, 'INVALID_QUERY', 'Simulation parameters are invalid.', 400);
  return success(c, createSimulatedMarket(query.data));
});


simulationRoutes.get('/simulation/agents', (c) => {
  const query = querySchema.safeParse(c.req.query());
  if (!query.success) return failure(c, 'INVALID_QUERY', 'Simulation parameters are invalid.', 400);
  const market = createSimulatedMarket(query.data);
  const signals = market.assets.flatMap((asset, index) => {
    const latest = asset.candles[asset.candles.length - 1];
    return runAgentStrategies({
      snapshotId: `sim-${market.seed}-${market.scenario}-${index}-${market.generatedAt}`,
      mintAddress: asset.mintAddress,
      capturedAt: market.generatedAt,
      token: { symbol: asset.symbol },
      pool: { address: asset.poolAddress, isPrimary: true },
      market: {
        priceUsd: asset.priceUsd,
        liquidityUsd: asset.liquidityUsd,
        marketCapUsd: asset.marketCapUsd,
        fdvUsd: asset.marketCapUsd * 1.15,
        volume: asset.volume,
        transactions: asset.transactions,
        priceChanges: asset.priceChanges,
      },
      sourceObservations: [{ provider: 'agent-arena-simulator', priceUsd: latest?.close ?? asset.priceUsd }],
      qualityStatus: 'valid',
      qualityFlags: ['SIMULATED_DATA'],
    });
  });
  return success(c, {
    source: 'agent-arena-simulator',
    isSimulated: true,
    scenario: market.scenario,
    seed: market.seed,
    generatedAt: market.generatedAt,
    disclaimer: market.disclaimer,
    signals,
  });
});

export { simulationRoutes };
