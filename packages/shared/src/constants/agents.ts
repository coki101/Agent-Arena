import type { Agent } from '../types/agent.js';

export const AGENT_CATALOG = [
  { id: 'SCOUT', name: 'SCOUT', description: 'Detects acceleration in short-window volume and buy-side activity.', status: 'active', strategyVersion: '1.0.0' },
  { id: 'ORACLE', name: 'ORACLE', description: 'Balances multi-horizon trend strength with mean-reversion risk.', status: 'active', strategyVersion: '1.0.0' },
  { id: 'SENTINEL', name: 'SENTINEL', description: 'Scores liquidity depth, valuation stretch and market-data integrity.', status: 'active', strategyVersion: '1.0.0' },
  { id: 'MOMENTUM', name: 'MOMENTUM', description: 'Measures short-term price, volume and transaction-flow acceleration.', status: 'active', strategyVersion: '1.0.0' },
  { id: 'CONTRARIAN', name: 'CONTRARIAN', description: 'Looks for exhaustion, short/long trend divergence and provider disagreement.', status: 'active', strategyVersion: '1.0.0' },
] as const satisfies readonly Agent[];

export type { AgentId } from '../types/agent.js';
