import { describe, expect, it } from 'vitest';
import type { AgentSignal } from '@agent-arena/shared';
import { classifyForwardReturn, createPredictions } from './engine.js';

const signal = (action: AgentSignal['action'], qualityStatus: AgentSignal['qualityStatus'] = 'valid'): AgentSignal => ({
  id: 'snapshot:SCOUT:1.0.0', snapshotId: 'snapshot', mintAddress: 'mint',
  symbol: 'TEST', agentId: 'SCOUT', strategyVersion: '1.0.0', action,
  score: 40, confidence: 70, reasonCodes: [], qualityStatus, createdAt: '2026-01-01T00:00:00.000Z',
});

describe('prediction engine', () => {
  it('creates fixed-horizon predictions only for directional usable signals', () => {
    const result = createPredictions([
      signal('bullish'), signal('bearish', 'partial'), signal('neutral'), signal('abstain'),
      signal('bullish', 'stale'),
    ], 2, '2026-01-01T00:00:00.000Z');
    expect(result).toHaveLength(8);
    expect(result.map((item) => item.horizonSeconds)).toEqual([300, 900, 3600, 14400, 300, 900, 3600, 14400]);
    expect(result[0]?.targetAt).toBe('2026-01-01T00:05:00.000Z');
    expect(result[4]?.direction).toBe('bearish');
  });

  it('does not create predictions from missing, invalid or zero prices', () => {
    expect(createPredictions([signal('bullish')], null, '2026-01-01T00:00:00.000Z')).toHaveLength(0);
    expect(createPredictions([signal('bullish')], 0, '2026-01-01T00:00:00.000Z')).toHaveLength(0);
    expect(createPredictions([signal('bullish')], 2, 'not-a-date')).toHaveLength(0);
  });

  it('scores bullish and bearish outcomes symmetrically and isolates flat moves', () => {
    expect(classifyForwardReturn('bullish', 3)).toBe('correct');
    expect(classifyForwardReturn('bullish', -3)).toBe('incorrect');
    expect(classifyForwardReturn('bearish', -3)).toBe('correct');
    expect(classifyForwardReturn('bearish', 3)).toBe('incorrect');
    expect(classifyForwardReturn('bullish', 0.1)).toBe('flat');
  });
});
