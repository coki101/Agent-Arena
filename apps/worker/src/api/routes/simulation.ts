import { Hono } from 'hono';
import { z } from 'zod';
import type { WorkerEnv } from '../../env.js';
import type { AgentId } from '@agent-arena/shared';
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


simulationRoutes.get('/simulation/leaderboard', (c) => {
  const query = querySchema.extend({
    horizon: z.coerce.number().int().refine((value) => [2, 4, 8, 12].includes(value)).default(4),
  }).safeParse(c.req.query());
  if (!query.success) return failure(c, 'INVALID_QUERY', 'Leaderboard parameters are invalid.', 400);

  const { scenario, seed, horizon } = query.data;
  const market = createSimulatedMarket({ scenario, seed, points: 96 });
  const agentIds: AgentId[] = ['SCOUT', 'ORACLE', 'SENTINEL', 'MOMENTUM', 'CONTRARIAN'];
  const metrics = new Map(agentIds.map((agentId) => [agentId, {
    agentId, evaluatedSignals: 0, correctSignals: 0, profitableAfterFees: 0,
    confidenceTotal: 0, directionalReturnTotal: 0, netEdgeTotal: 0,
  }]));

  market.assets.forEach((asset, assetIndex) => {
    const candles = asset.candles;
    for (let index = 47; index + horizon < candles.length; index += 1) {
      const current = candles[index];
      const future = candles[index + horizon];
      if (!current || !future || current.close <= 0) continue;
      const history = candles.slice(0, index + 1);
      const sumVolume = (count: number): number =>
        history.slice(-count).reduce((total, candle) => total + candle.volume, 0);
      const changeOver = (count: number): number => {
        const baseline = candles[Math.max(0, index - count + 1)]?.open ?? current.open;
        return baseline > 0 ? ((current.close - baseline) / baseline) * 100 : 0;
      };
      const buyBias = scenario === 'bull' ? 0.64 : scenario === 'bear' ? 0.36 : 0.5;
      const signals = runAgentStrategies({
        snapshotId: `walk-forward-${scenario}-${seed}-${assetIndex}-${index}`,
        mintAddress: asset.mintAddress,
        capturedAt: new Date(current.timestamp * 1000).toISOString(),
        token: { symbol: asset.symbol },
        pool: { address: asset.poolAddress, isPrimary: true },
        market: {
          priceUsd: current.close,
          liquidityUsd: asset.liquidityUsd,
          marketCapUsd: asset.marketCapUsd,
          fdvUsd: asset.marketCapUsd * 1.15,
          volume: {
            m5: current.volume * 0.04,
            h1: sumVolume(2) * 0.225,
            h6: sumVolume(12) * (2.2 / 12),
            h24: sumVolume(48) * (8.5 / 48),
          },
          transactions: {
            buysM5: Math.round(12 * buyBias),
            sellsM5: Math.round(12 * (1 - buyBias)),
            buysH1: Math.round(110 * buyBias),
            sellsH1: Math.round(110 * (1 - buyBias)),
            buysH24: Math.round(820 * buyBias),
            sellsH24: Math.round(820 * (1 - buyBias)),
          },
          priceChanges: {
            m5: changeOver(1), h1: changeOver(2),
            h6: changeOver(12), h24: changeOver(48),
          },
        },
        sourceObservations: [{ provider: 'agent-arena-simulator', priceUsd: current.close }],
        qualityStatus: 'valid',
        qualityFlags: ['SIMULATED_DATA', 'WALK_FORWARD_EVALUATION'],
      });

      const realizedReturnPct = ((future.close - current.close) / current.close) * 100;
      for (const signal of signals) {
        if (signal.action !== 'bullish' && signal.action !== 'bearish') continue;
        const row = metrics.get(signal.agentId);
        if (!row) continue;
        const directionalReturnPct = signal.action === 'bullish' ? realizedReturnPct : -realizedReturnPct;
        const netEdgePct = directionalReturnPct - 0.2;
        row.evaluatedSignals += 1;
        if (directionalReturnPct > 0) row.correctSignals += 1;
        if (netEdgePct > 0) row.profitableAfterFees += 1;
        row.confidenceTotal += signal.confidence;
        row.directionalReturnTotal += directionalReturnPct;
        row.netEdgeTotal += netEdgePct;
      }
    }
  });

  const results = [...metrics.values()].map((row) => {
    const count = row.evaluatedSignals;
    const accuracyPct = count ? row.correctSignals / count * 100 : 0;
    const positiveAfterFeesPct = count ? row.profitableAfterFees / count * 100 : 0;
    return {
      agentId: row.agentId,
      evaluatedSignals: count,
      correctSignals: row.correctSignals,
      profitableAfterFees: row.profitableAfterFees,
      accuracyPct: Number(accuracyPct.toFixed(2)),
      positiveAfterFeesPct: Number(positiveAfterFeesPct.toFixed(2)),
      averageConfidencePct: count ? Number((row.confidenceTotal / count).toFixed(2)) : 0,
      averageDirectionalReturnPct: count ? Number((row.directionalReturnTotal / count).toFixed(4)) : 0,
      averageNetEdgePct: count ? Number((row.netEdgeTotal / count).toFixed(4)) : 0,
      rankScorePct: Number((accuracyPct * 0.7 + positiveAfterFeesPct * 0.3).toFixed(2)),
    };
  }).sort((a, b) => b.rankScorePct - a.rankScorePct || b.evaluatedSignals - a.evaluatedSignals);

  return success(c, {
    source: 'agent-arena-walk-forward-simulator',
    isSimulated: true,
    scenario, seed,
    horizonCandles: horizon,
    horizonMinutes: horizon * 30,
    candleIntervalSeconds: market.candleIntervalSeconds,
    evaluatedAssets: market.assets.length,
    evaluationWindow: '96 synthetic 30-minute candles; first 48 candles form the feature window; each prediction is scored against a later candle.',
    simulatedRoundTripFeesPct: 0.2,
    generatedAt: market.generatedAt,
    disclaimer: 'Synthetic walk-forward evaluation only. Metrics are not live performance, audited backtests, or evidence of future returns.',
    results,
  });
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
