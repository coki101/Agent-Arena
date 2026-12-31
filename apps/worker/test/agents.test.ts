import { describe, expect, it } from 'vitest';
import { runAgentStrategies, type AgentSnapshotInput } from '../src/modules/agents/engine.js';

const snapshot: AgentSnapshotInput = {
  snapshotId: 'snapshot-001',
  mintAddress: 'DezXAZ8z7PnrnRJjz3wXBoRgixCaZz8wY6rKjZn3HCzX',
  capturedAt: '2026-12-31T12:00:00.000Z',
  token: { symbol: 'TEST' },
  pool: { address: '58oQChx4yWmvKdwLLZzBi4ChoCc2fqCUWBkwMihLYQo2', isPrimary: true },
  market: {
    priceUsd: 0.001, liquidityUsd: 25000, marketCapUsd: 800000, fdvUsd: 900000,
    volume: { m5: 1500, h1: 9000, h6: 40000, h24: 100000 },
    transactions: { buysM5: 28, sellsM5: 8, buysH1: 150, sellsH1: 90, buysH24: 1000, sellsH24: 700 },
    priceChanges: { m5: 4, h1: 8, h6: 18, h24: 35 },
  },
  sourceObservations: [{ provider: 'dexscreener', priceUsd: 0.001 }, { provider: 'geckoterminal', priceUsd: 0.00101 }],
  qualityStatus: 'valid', qualityFlags: [],
};

describe('deterministic agent strategies', () => {
  it('runs five versioned strategies on the same frozen snapshot', () => {
    const results = runAgentStrategies(snapshot);
    expect(results.map((x) => x.agentId)).toEqual(['SCOUT', 'ORACLE', 'SENTINEL', 'MOMENTUM', 'CONTRARIAN']);
    expect(results.every((x) => x.snapshotId === snapshot.snapshotId && x.strategyVersion === '1.0.0')).toBe(true);
    expect(results.every((x) => x.confidence >= 0 && x.confidence <= 100)).toBe(true);
  });
  it('is deterministic for identical snapshot input', () => {
    expect(runAgentStrategies(snapshot)).toEqual(runAgentStrategies(snapshot));
  });
  it('forces abstention for stale data and missing primary pools', () => {
    expect(runAgentStrategies({ ...snapshot, qualityStatus: 'stale' }).every((x) => x.action === 'abstain')).toBe(true);
    expect(runAgentStrategies({ ...snapshot, pool: null }).every((x) => x.action === 'abstain')).toBe(true);
  });
});
