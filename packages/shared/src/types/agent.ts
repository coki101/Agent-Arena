export type AgentStatus = 'pending' | 'active' | 'disabled';

export interface Agent {
  id: string;
  name: string;
  description: string;
  status: AgentStatus;
  strategyVersion: string;
}
