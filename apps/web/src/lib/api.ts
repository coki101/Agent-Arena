import type {
  Agent,
  AgentSignal,
  ApiResponse,
  MarketDataProvidersOverview,
  MarketObservationRecord,
  OhlcvCandle,
  SystemStatus,
  StoredMarketSnapshot,
  TokenDetailWithSnapshot,
  TokenListItem,
  PaginatedResult,
} from '@agent-arena/shared';

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '');

const request = async <T>(path: string): Promise<T> => {
  const response = await fetch(API_BASE_URL + path, {
    headers: { Accept: 'application/json' },
  });

  let payload: ApiResponse<T>;
  try {
    payload = (await response.json()) as ApiResponse<T>;
  } catch {
    throw new Error(`The API returned an invalid response (HTTP ${response.status}).`);
  }

  if (!response.ok || !payload.ok) {
    const message = payload.ok ? 'The API request failed.' : payload.error.message;
    throw new Error(message);
  }

  return payload.data;
};

export interface TokenListQuery {
  limit?: number;
  offset?: number;
  sort?: 'last_seen' | 'liquidity' | 'volume';
  order?: 'asc' | 'desc';
  status?: 'unverified' | 'valid' | 'invalid' | 'unavailable';
  search?: string;
}

export const getSystemStatus = (): Promise<SystemStatus> =>
  request<SystemStatus>('/api/system/status');

export const getAgents = (): Promise<Agent[]> => request<Agent[]>('/api/agents');

export const getLatestAgentSignals = (): Promise<AgentSignal[]> =>
  request<AgentSignal[]>('/api/agents/signals/latest');

export const getTokenAgentSignals = (mintAddress: string, limit = 25): Promise<AgentSignal[]> =>
  request<AgentSignal[]>(`/api/tokens/${encodeURIComponent(mintAddress)}/signals?limit=${limit}`);

export const getDataProviders = (): Promise<MarketDataProvidersOverview> =>
  request<MarketDataProvidersOverview>('/api/data/providers');

export const getTokens = (query: TokenListQuery = {}): Promise<PaginatedResult<TokenListItem>> => {
  const params = new URLSearchParams();
  if (query.limit !== undefined) params.set('limit', String(query.limit));
  if (query.offset !== undefined) params.set('offset', String(query.offset));
  if (query.sort) params.set('sort', query.sort);
  if (query.order) params.set('order', query.order);
  if (query.status) params.set('status', query.status);
  if (query.search) params.set('search', query.search);
  const suffix = params.size > 0 ? `?${params.toString()}` : '';
  return request<PaginatedResult<TokenListItem>>(`/api/tokens${suffix}`);
};

export const getToken = (mintAddress: string): Promise<TokenDetailWithSnapshot> =>
  request<TokenDetailWithSnapshot>(`/api/tokens/${encodeURIComponent(mintAddress)}`);

export const getTokenSnapshots = (
  mintAddress: string,
  query: { limit?: number; offset?: number } = {},
): Promise<PaginatedResult<StoredMarketSnapshot>> => {
  const params = new URLSearchParams();
  if (query.limit !== undefined) params.set('limit', String(query.limit));
  if (query.offset !== undefined) params.set('offset', String(query.offset));
  const suffix = params.size > 0 ? `?${params.toString()}` : '';
  return request<PaginatedResult<StoredMarketSnapshot>>(
    `/api/tokens/${encodeURIComponent(mintAddress)}/snapshots${suffix}`,
  );
};

export const getTokenObservations = (
  mintAddress: string,
  query: { limit?: number; offset?: number; provider?: string } = {},
): Promise<PaginatedResult<MarketObservationRecord>> => {
  const params = new URLSearchParams();
  if (query.limit !== undefined) params.set('limit', String(query.limit));
  if (query.offset !== undefined) params.set('offset', String(query.offset));
  if (query.provider) params.set('provider', query.provider);
  const suffix = params.size > 0 ? `?${params.toString()}` : '';
  return request<PaginatedResult<MarketObservationRecord>>(
    `/api/tokens/${encodeURIComponent(mintAddress)}/observations${suffix}`,
  );
};

export const getPoolOhlcv = (
  poolAddress: string,
  query: { mint?: string; timeframe?: string; limit?: number; before?: number } = {},
): Promise<{
  poolAddress: string;
  mintAddress: string;
  timeframe: string;
  items: OhlcvCandle[];
  pagination: { limit: number; before: number | null; hasMore: boolean };
}> => {
  const params = new URLSearchParams();
  if (query.mint) params.set('mint', query.mint);
  if (query.timeframe) params.set('timeframe', query.timeframe);
  if (query.limit !== undefined) params.set('limit', String(query.limit));
  if (query.before !== undefined) params.set('before', String(query.before));
  const suffix = params.size > 0 ? `?${params.toString()}` : '';
  return request(`/api/pools/${encodeURIComponent(poolAddress)}/ohlcv${suffix}`);
};

export interface AgentLeaderboardEntry {
  agentId: string;
  horizonSeconds: number;
  predictions: number;
  evaluated: number;
  correct: number;
  incorrect: number;
  flat: number;
  unavailable: number;
  directionalAccuracy: number | null;
  averageDirectionalMovePct: number | null;
}

export const getAgentLeaderboard = (horizonSeconds?: number): Promise<AgentLeaderboardEntry[]> => {
  const suffix = horizonSeconds === undefined ? '' : `?horizon=${horizonSeconds}`;
  return request<AgentLeaderboardEntry[]>(`/api/performance/leaderboard${suffix}`);
};

export interface TokenPrediction {
  id: string; agentId: string; strategyVersion: string; horizonSeconds: number;
  direction: 'bullish' | 'bearish'; referencePrice: number; targetAt: string; createdAt: string;
  outcome: 'correct' | 'incorrect' | 'flat' | 'unavailable' | null;
  observedAt: string | null; observedPrice: number | null; forwardReturnPct: number | null;
  directionalMovePct: number | null; dataQuality: 'valid' | 'partial' | 'unavailable' | null;
}

export const getTokenPredictions = (mintAddress: string, limit = 50): Promise<TokenPrediction[]> =>
  request<TokenPrediction[]>(`/api/tokens/${encodeURIComponent(mintAddress)}/predictions?limit=${limit}`);