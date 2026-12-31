export type MarketDataProvider = 'dexscreener' | 'geckoterminal' | 'jupiter' | 'helius';

export type DataQualityStatus =
  | 'valid'
  | 'partial'
  | 'stale'
  | 'conflicted'
  | 'invalid'
  | 'unavailable';

export type ProviderOperationalStatus =
  | 'healthy'
  | 'degraded'
  | 'disabled'
  | 'missing_credentials'
  | 'rate_limited'
  | 'unavailable'
  | 'unknown';

export type TokenValidationStatus = 'unverified' | 'valid' | 'invalid' | 'unavailable';

export type OhlcvTimeframe = 'minute_1' | 'minute_5' | 'minute_15' | 'hour_1' | 'hour_4' | 'day_1';

export interface NormalizedMarketSnapshot {
  chainId: 'solana';
  token: {
    mintAddress: string;
    name: string | null;
    symbol: string | null;
    decimals: number | null;
    tokenProgram: string | null;
  };
  pool: {
    address: string;
    dexId: string | null;
    baseMint: string;
    quoteMint: string;
    isPrimary: boolean;
    primaryReason: string | null;
    createdAt: string | null;
  } | null;
  market: {
    priceUsd: number | null;
    priceUsdRaw: string | null;
    liquidityUsd: number | null;
    marketCapUsd: number | null;
    fdvUsd: number | null;
    volume: { m5: number | null; h1: number | null; h6: number | null; h24: number | null };
    transactions: {
      buysM5: number | null;
      sellsM5: number | null;
      buysH1: number | null;
      sellsH1: number | null;
      buysH24: number | null;
      sellsH24: number | null;
    };
    priceChanges: { m5: number | null; h1: number | null; h6: number | null; h24: number | null };
  };
  provenance: {
    provider: MarketDataProvider;
    providerPoolId: string | null;
    sourceTimestamp: string | null;
    fetchedAt: string;
    blockId: number | null;
  };
  quality: {
    status: DataQualityStatus;
    flags: string[];
    dataAgeSeconds: number | null;
  };
}

export interface TokenListItem {
  mintAddress: string;
  name: string | null;
  symbol: string | null;
  decimals: number | null;
  validationStatus: TokenValidationStatus;
  firstSeenAt: string;
  lastSeenAt: string;
  primaryPoolAddress: string | null;
  dexId: string | null;
  priceUsd: number | null;
  liquidityUsd: number | null;
  volumeH24: number | null;
  qualityStatus: DataQualityStatus | null;
  qualityFlags: string[];
  lastObservationAt: string | null;
}

export interface TokenDetail {
  token: {
    mintAddress: string;
    chainId: 'solana';
    name: string | null;
    symbol: string | null;
    decimals: number | null;
    tokenProgram: string | null;
    validationStatus: TokenValidationStatus;
    validatedAt: string | null;
    firstSeenAt: string;
    lastSeenAt: string;
  };
  pools: Array<{
    poolAddress: string;
    dexId: string | null;
    baseMint: string;
    quoteMint: string;
    isPrimary: boolean;
    primaryReason: string | null;
    createdAtSource: string | null;
    lastSeenAt: string;
  }>;
  sources: Array<{
    provider: MarketDataProvider;
    discoveryType: string;
    isPromoted: boolean;
    firstDetectedAt: string;
    lastDetectedAt: string;
  }>;
  latestObservations: Array<{
    id: number;
    provider: MarketDataProvider;
    poolAddress: string | null;
    priceUsd: number | null;
    liquidityUsd: number | null;
    marketCapUsd: number | null;
    fdvUsd: number | null;
    blockId: number | null;
    sourceTimestamp: string | null;
    fetchedAt: string;
    qualityStatus: DataQualityStatus;
    qualityFlags: string[];
  }>;
}

export interface ProviderStatus {
  provider: MarketDataProvider;
  enabled: boolean;
  status: ProviderOperationalStatus;
  credentials: 'present' | 'missing' | 'not_required';
  lastRequestAt: string | null;
  lastSuccessAt: string | null;
  lastErrorAt: string | null;
  lastStatusCode: number | null;
  lastErrorCode: string | null;
  consecutiveErrors: number;
  cooldownUntil: string | null;
  requestsLastHour: number;
  rateLimitsLastHour: number;
}

export interface IngestionRunSummary {
  id: string;
  jobType: string;
  startedAt: string;
  completedAt: string | null;
  status: 'running' | 'completed' | 'partial' | 'failed' | 'skipped';
  providersUsed: string[];
  tokensDiscovered: number;
  poolsDiscovered: number;
  observationsSaved: number;
  candlesSaved: number;
  errorsCount: number;
  summary: Record<string, unknown> | null;
}

export interface OhlcvCandle {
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

export interface MarketDataSystemSummary {
  enabled: boolean;
  lastRunAt: string | null;
  lastRunStatus: string | null;
  tokensCount: number;
  poolsCount: number;
  observationsCount: number;
  providers: ProviderStatus[];
}

export interface PageInfo {
  limit: number;
  offset: number;
  total: number;
  hasMore: boolean;
}

export interface PaginatedResult<T> {
  items: T[];
  pagination: PageInfo;
}

export interface MarketDataProvidersOverview extends MarketDataSystemSummary {
  discoveryEnabled: boolean;
  degradedProviders: MarketDataProvider[];
}

export interface SnapshotSourceObservation {
  provider: MarketDataProvider;
  poolAddress: string | null;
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
}

export interface SnapshotOnChainValidation {
  validationStatus: TokenValidationStatus;
  tokenProgram: string | null;
  decimals: number | null;
  validatedAt: string | null;
  supplyRaw: string | null;
  mintAuthority: string | null;
  freezeAuthority: string | null;
  reason: string | null;
}

export interface StoredMarketSnapshot {
  id: string;
  schemaVersion: string;
  poolAddress: string | null;
  capturedAt: string;
  market: {
    token: NormalizedMarketSnapshot['token'];
    pool: NormalizedMarketSnapshot['pool'];
    market: NormalizedMarketSnapshot['market'];
  };
  provenance: NormalizedMarketSnapshot['provenance'];
  sourceObservations: SnapshotSourceObservation[];
  onChainValidation: SnapshotOnChainValidation | null;
  qualityStatus: DataQualityStatus;
  qualityFlags: string[];
}

export interface TokenDetailWithSnapshot extends TokenDetail {
  latestSnapshot: StoredMarketSnapshot | null;
}

export interface MarketObservationRecord {
  id: number;
  mintAddress: string;
  poolAddress: string | null;
  provider: MarketDataProvider;
  priceUsd: number | null;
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
}
