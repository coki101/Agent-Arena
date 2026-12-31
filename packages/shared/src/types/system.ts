import type { MarketDataSystemSummary } from '../market-data/types.js';

export type ComponentStatus = 'healthy' | 'degraded' | 'unavailable';

export interface SystemComponentStatus {
  status: ComponentStatus;
  message: string;
}

export interface SystemStatus {
  status: 'healthy' | 'degraded';
  api: SystemComponentStatus;
  database: SystemComponentStatus;
  workersAI: {
    configured: boolean;
    inferenceChecked: false;
  };
  environment: string;
  lastCheckedAt: string;
  marketData?: MarketDataSystemSummary;
}
