import type {
  Agent, AgentSignal, ApiResponse, MarketDataProvidersOverview, MarketObservationRecord,
  OhlcvCandle, SystemStatus, StoredMarketSnapshot, TokenDetailWithSnapshot, TokenListItem, PaginatedResult,
} from '@agent-arena/shared';

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '');
const request = async <T>(path: string): Promise<T> => {
  const response = await fetch(API_BASE_URL + path, { headers: { Accept: 'application/json' } });
  let payload: ApiResponse<T>;
  try { payload = await response.json() as ApiResponse<T>; }
  catch { throw new Error(`The API returned an invalid response (HTTP ${response.status}).`); }
  if (!response.ok || !payload.ok) throw new Error(payload.ok ? 'The API request failed.' : payload.error.message);
  return payload.data;
};
export interface TokenListQuery { limit?: number; offset?: number; sort?: 'last_seen' | 'liquidity' | 'volume'; order?: 'asc' | 'desc'; status?: 'unverified' | 'valid' | 'invalid' | 'unavailable'; search?: string; }
export const getSystemStatus = (): Promise<SystemStatus> => request<SystemStatus>('/api/system/status');
export const getAgents = (): Promise<Agent[]> => request<Agent[]>('/api/agents');
export const getLatestAgentSignals = (): Promise<AgentSignal[]> => request<AgentSignal[]>('/api/agents/signals/latest');
export const getTokenAgentSignals = (mintAddress: string, limit = 25): Promise<AgentSignal[]> => request<AgentSignal[]>(`/api/tokens/${encodeURIComponent(mintAddress)}/signals?limit=${limit}`);
export const getDataProviders = (): Promise<MarketDataProvidersOverview> => request<MarketDataProvidersOverview>('/api/data/providers');
export const getTokens = (query: TokenListQuery = {}): Promise<PaginatedResult<TokenListItem>> => {
  const params = new URLSearchParams();
  if (query.limit !== undefined) params.set('limit', String(query.limit));
  if (query.offset !== undefined) params.set('offset', String(query.offset));
  if (query.sort) params.set('sort', query.sort);
  if (query.order) params.set('order', query.order);
  if (query.status) params.set('status', query.status);
  if (query.search) params.set('search', query.search);
  return request<PaginatedResult<TokenListItem>>(`/api/tokens${params.size ? `?${params}` : ''}`);
};
export const getToken = (mintAddress: string): Promise<TokenDetailWithSnapshot> => request<TokenDetailWithSnapshot>(`/api/tokens/${encodeURIComponent(mintAddress)}`);
export const getTokenSnapshots = (mintAddress: string, query: { limit?: number; offset?: number } = {}): Promise<PaginatedResult<StoredMarketSnapshot>> => {
  const params = new URLSearchParams();
  if (query.limit !== undefined) params.set('limit', String(query.limit));
  if (query.offset !== undefined) params.set('offset', String(query.offset));
  return request<PaginatedResult<StoredMarketSnapshot>>(`/api/tokens/${encodeURIComponent(mintAddress)}/snapshots${params.size ? `?${params}` : ''}`);
};
export const getTokenObservations = (mintAddress: string, query: { limit?: number; offset?: number; provider?: string } = {}): Promise<PaginatedResult<MarketObservationRecord>> => {
  const params = new URLSearchParams();
  if (query.limit !== undefined) params.set('limit', String(query.limit));
  if (query.offset !== undefined) params.set('offset', String(query.offset));
  if (query.provider) params.set('provider', query.provider);
  return request<PaginatedResult<MarketObservationRecord>>(`/api/tokens/${encodeURIComponent(mintAddress)}/observations${params.size ? `?${params}` : ''}`);
};
export const getPoolOhlcv = (poolAddress: string, query: { mint?: string; timeframe?: string; limit?: number; before?: number } = {}): Promise<{ poolAddress: string; mintAddress: string; timeframe: string; items: OhlcvCandle[]; pagination: { limit: number; before: number | null; hasMore: boolean } }> => {
  const params = new URLSearchParams();
  if (query.mint) params.set('mint', query.mint);
  if (query.timeframe) params.set('timeframe', query.timeframe);
  if (query.limit !== undefined) params.set('limit', String(query.limit));
  if (query.before !== undefined) params.set('before', String(query.before));
  return request<{ poolAddress: string; mintAddress: string; timeframe: string; items: OhlcvCandle[]; pagination: { limit: number; before: number | null; hasMore: boolean } }>(`/api/pools/${encodeURIComponent(poolAddress)}/ohlcv${params.size ? `?${params}` : ''}`);
};
export interface SimulationAsset {
  mintAddress: string; poolAddress: string; name: string; symbol: string;
  priceUsd: number; liquidityUsd: number; marketCapUsd: number;
  volume: { m5: number; h1: number; h6: number; h24: number };
  transactions: { buysM5: number; sellsM5: number; buysH1: number; sellsH1: number; buysH24: number; sellsH24: number };
  priceChanges: { m5: number; h1: number; h6: number; h24: number };
  candles: Array<{ timestamp: number; open: number; high: number; low: number; close: number; volume: number }>;
}
export interface SimulationMarket {
  source: 'agent-arena-simulator'; isSimulated: true; disclaimer: string;
  scenario: 'bull' | 'bear' | 'volatile' | 'sideways'; seed: number; generatedAt: string;
  candleIntervalSeconds: number; historyDurationSeconds: number; assets: SimulationAsset[];
}
export const getSimulationMarket = (scenario: SimulationMarket['scenario'], seed = 42): Promise<SimulationMarket> =>
  request(`/api/simulation/market?scenario=${scenario}&seed=${seed}`);
export const getSimulationSignals = (scenario: SimulationMarket['scenario'], seed = 42) =>
  request<{ source: string; isSimulated: true; scenario: string; seed: number; generatedAt: string; disclaimer: string; signals: AgentSignal[] }>(`/api/simulation/agents?scenario=${scenario}&seed=${seed}`);

export interface SimulationLeaderboardRow {
  agentId: 'SCOUT' | 'ORACLE' | 'SENTINEL' | 'MOMENTUM' | 'CONTRARIAN';
  evaluatedSignals: number;
  correctSignals: number;
  profitableAfterFees: number;
  accuracyPct: number;
  positiveAfterFeesPct: number;
  averageConfidencePct: number;
  averageDirectionalReturnPct: number;
  averageNetEdgePct: number;
  rankScorePct: number;
}
export interface SimulationLeaderboard {
  source: 'agent-arena-walk-forward-simulator';
  isSimulated: true;
  scenario: SimulationMarket['scenario'];
  seed: number;
  horizonCandles: number;
  horizonMinutes: number;
  candleIntervalSeconds: number;
  evaluatedAssets: number;
  evaluationWindow: string;
  simulatedRoundTripFeesPct: number;
  generatedAt: string;
  disclaimer: string;
  results: SimulationLeaderboardRow[];
}
export const getSimulationLeaderboard = (
  scenario: SimulationMarket['scenario'], seed = 42, horizon = 4,
): Promise<SimulationLeaderboard> =>
  request(`/api/simulation/leaderboard?scenario=${scenario}&seed=${seed}&horizon=${horizon}`);
