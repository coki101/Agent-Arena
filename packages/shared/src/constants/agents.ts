import type { Agent } from '../types/agent.js';

export const AGENT_CATALOG = [
  {
    id: 'SCOUT',
    name: 'SCOUT',
    description: 'Candidate discovery and early activity acceleration.',
    status: 'pending',
    strategyVersion: '0.0.0',
  },
  {
    id: 'ORACLE',
    name: 'ORACLE',
    description: 'Statistical trend, volatility, and mean-reversion analysis.',
    status: 'pending',
    strategyVersion: '0.0.0',
  },
  {
    id: 'SENTINEL',
    name: 'SENTINEL',
    description: 'Liquidity, concentration, and data-quality risk checks.',
    status: 'pending',
    strategyVersion: '0.0.0',
  },
  {
    id: 'MOMENTUM',
    name: 'MOMENTUM',
    description: 'Price, volume, and transaction acceleration analysis.',
    status: 'pending',
    strategyVersion: '0.0.0',
  },
  {
    id: 'CONTRARIAN',
    name: 'CONTRARIAN',
    description: 'Contradiction checks and missing-evidence review.',
    status: 'pending',
    strategyVersion: '0.0.0',
  },
] as const satisfies readonly Agent[];

export type AgentId = (typeof AGENT_CATALOG)[number]['id'];
