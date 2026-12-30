import { describe, expect, it } from 'vitest';
import { AGENT_CATALOG, agentSchema } from './index.js';

describe('agent catalogue', () => {
  it('contains exactly five pending agent definitions', () => {
    expect(AGENT_CATALOG).toHaveLength(5);
    expect(AGENT_CATALOG.map((agent) => agent.id)).toEqual([
      'SCOUT',
      'ORACLE',
      'SENTINEL',
      'MOMENTUM',
      'CONTRARIAN',
    ]);
    expect(AGENT_CATALOG.every((agent) => agent.status === 'pending')).toBe(true);
  });

  it('validates every catalogue entry with the shared schema', () => {
    expect(agentSchema.array().parse(AGENT_CATALOG)).toHaveLength(5);
  });
});
