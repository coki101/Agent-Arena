import type {
  DataQualityStatus,
  MarketDataProvider,
  OhlcvTimeframe,
  ProviderOperationalStatus,
} from '@agent-arena/shared';

export interface DiscoveryCandidate {
  mintAddress: string;
  name: string | null;
  symbol: string | null;
  provider: MarketDataProvider;
  discoveryType: string;
  isPromoted: boolean;
  metadata: Record<string, unknown>;
}

export interface NormalizedPool {
  address: string;
  dexId: string | null;
  name: string | null;
  baseMint: string;
  quoteMint: string;
  baseName: string | null;
  baseSymbol: string | null;
  quoteName: string | null;
  quoteSymbol: string | null;
  createdAt: string | null;
  liquidityUsd: number | null;
  marketCapUsd: number | null;
  fdvUsd: number | null;
  metadata: Record<string, unknown>;
}

export interface NormalizedObservation {
  mintAddress: string;
  poolAddress: string | null;
  provider: MarketDataProvider;
  priceUsd: number | null;
  priceUsdRaw: string | null;
  liquidityUsd: number | null;
  marketCapUsd: number | null;
  fdvUsd: number | null;
  volume: Record<string, number | null>;
  transactions: Record<string, number | null>;
  priceChanges: Record<string, number | null>;
  blockId: number | null;
  sourceTimestamp: string | null;
  fetchedAt: string;
  qualityStatus: DataQualityStatus;
  qualityFlags: string[];
  rawPayload: unknown;
}

export interface NormalizedCandle {
  poolAddress: string;
  mintAddress: string;
  provider: MarketDataProvider;
  timeframe: OhlcvTimeframe;
  timestamp: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  fetchedAt: string;
  qualityStatus: DataQualityStatus;
}

export interface ProviderResult<T> {
  data: T;
  fetchedAt: string;
  cacheHit: boolean;
  stale: boolean;
  statusCode: number | null;
}

export interface ProviderHealthUpdate {
  provider: MarketDataProvider;
  enabled: boolean;
  status: ProviderOperationalStatus;
  statusCode?: number | null;
  errorCode?: string | null;
  cooldownUntil?: string | null;
}

export interface IngestionMetrics {
  tokensDiscovered: number;
  poolsDiscovered: number;
  observationsSaved: number;
  candlesSaved: number;
  errorsCount: number;
  providersUsed: string[];
  errors: Array<{ provider: string; code: string; message: string }>;
}
