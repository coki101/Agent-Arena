export type AgentId = 'SCOUT' | 'ORACLE' | 'SENTINEL' | 'MOMENTUM' | 'CONTRARIAN';
export type AgentStatus = 'pending' | 'active' | 'disabled';
export type AgentAction = 'bullish' | 'bearish' | 'neutral' | 'abstain';

export interface Agent {
  id: AgentId;
  name: string;
  description: string;
  status: AgentStatus;
  strategyVersion: string;
}

export interface AgentSignal {
  id: string;
  snapshotId: string;
  mintAddress: string;
  symbol: string | null;
  agentId: AgentId;
  strategyVersion: string;
  action: AgentAction;
  score: number;
  confidence: number;
  reasonCodes: string[];
  qualityStatus: 'valid' | 'partial' | 'stale' | 'conflicted' | 'invalid' | 'unavailable';
  createdAt: string;
}
