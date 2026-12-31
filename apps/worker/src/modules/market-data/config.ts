import type { WorkerEnv } from '../../env.js';

export interface ProviderBudget {
  bucketSeconds: number;
  maxRequests: number;
}

export interface MarketDataConfig {
  discoveryEnabled: boolean;
  ingestionEnabled: boolean;
  providers: {
    dexscreener: { enabled: boolean; cacheTtlSeconds: number; budget: ProviderBudget };
    geckoterminal: { enabled: boolean; cacheTtlSeconds: number; discoveryPages: number; budget: ProviderBudget };
    jupiter: { enabled: boolean; apiKey: string | null; cacheTtlSeconds: number; budget: ProviderBudget };
    helius: { enabled: boolean; apiKey: string | null; validationTtlSeconds: number; budget: ProviderBudget };
  };
  maxCandidatesPerRun: number;
  maxPoolsPerRun: number;
  maxHeliusValidationsPerRun: number;
  minPrimaryPoolLiquidityUsd: number;
  priceConflictThresholdPercent: number;
  requestTimeoutMs: number;
  retentionDays: { cache: number; observations: number; usage: number; runs: number; events: number };
}

const bool = (value: string | undefined, fallback: boolean): boolean => {
  if (value === undefined || value.trim() === '') return fallback;
  return ['1', 'true', 'yes', 'on'].includes(value.trim().toLowerCase());
};

const int = (value: string | undefined, fallback: number, min: number, max: number): number => {
  const parsed = Number(value);
  return value !== undefined && Number.isInteger(parsed) && parsed >= min && parsed <= max ? parsed : fallback;
};

const decimal = (value: string | undefined, fallback: number, min: number, max: number): number => {
  const parsed = Number(value);
  return value !== undefined && Number.isFinite(parsed) && parsed >= min && parsed <= max ? parsed : fallback;
};

export const getMarketDataConfig = (env: WorkerEnv['Bindings']): MarketDataConfig => {
  const jupiterKey = env.JUPITER_API_KEY?.trim() || null;
  const heliusKey = env.HELIUS_API_KEY?.trim() || null;

  return {
    discoveryEnabled: bool(env.DATA_DISCOVERY_ENABLED, true),
    ingestionEnabled: bool(env.DATA_INGESTION_ENABLED, true),
    providers: {
      dexscreener: {
        enabled: bool(env.DEX_SCREENER_ENABLED, true),
        cacheTtlSeconds: int(env.DEX_SCREENER_CACHE_TTL_SECONDS, 60, 10, 3600),
        // The published profile/boost endpoints are 60 RPM; reserve headroom for other clients.
        budget: { bucketSeconds: 60, maxRequests: 50 },
      },
      geckoterminal: {
        enabled: bool(env.GECKOTERMINAL_ENABLED, true),
        cacheTtlSeconds: int(env.GECKOTERMINAL_CACHE_TTL_SECONDS, 60, 30, 3600),
        discoveryPages: int(env.GECKOTERMINAL_MAX_DISCOVERY_PAGES, 1, 1, 3),
        // Public API documentation states approximately 10 calls/minute; use 8.
        budget: { bucketSeconds: 60, maxRequests: 8 },
      },
      jupiter: {
        enabled: bool(env.JUPITER_ENABLED, true),
        apiKey: jupiterKey,
        cacheTtlSeconds: int(env.JUPITER_CACHE_TTL_SECONDS, 30, 5, 600),
        // Current keyless limit is 0.5 RPS; with a free key it is 1 RPS.
        budget: jupiterKey ? { bucketSeconds: 1, maxRequests: 1 } : { bucketSeconds: 2, maxRequests: 1 },
      },
      helius: {
        enabled: bool(env.HELIUS_ENABLED, true) && heliusKey !== null,
        apiKey: heliusKey,
        validationTtlSeconds: int(env.HELIUS_CACHE_TTL_SECONDS, 21_600, 300, 604_800),
        // Helius Free currently publishes 10 RPS; reserve 2 RPS for retries/other callers.
        budget: { bucketSeconds: 1, maxRequests: 8 },
      },
    },
    maxCandidatesPerRun: int(env.DATA_MAX_CANDIDATES_PER_RUN, 10, 1, 200),
    maxPoolsPerRun: int(env.DATA_MAX_POOLS_PER_RUN, 1, 1, 10),
    maxHeliusValidationsPerRun: int(env.DATA_MAX_HELIUS_VALIDATIONS_PER_RUN, 1, 0, 20),
    minPrimaryPoolLiquidityUsd: decimal(env.DATA_MIN_PRIMARY_POOL_LIQUIDITY_USD, 100, 0, 1_000_000),
    priceConflictThresholdPercent: decimal(env.PRICE_CONFLICT_THRESHOLD_PERCENT, 5, 0.1, 100),
    requestTimeoutMs: int(env.DATA_PROVIDER_TIMEOUT_MS, 8_000, 1_000, 20_000),
    retentionDays: {
      cache: int(env.DATA_CACHE_RETENTION_DAYS, 7, 1, 90),
      observations: int(env.DATA_OBSERVATION_RETENTION_DAYS, 90, 7, 730),
      usage: int(env.DATA_USAGE_RETENTION_DAYS, 30, 1, 180),
      runs: int(env.DATA_RUN_RETENTION_DAYS, 30, 1, 180),
      events: int(env.DATA_EVENT_RETENTION_DAYS, 30, 1, 180),
    },
  };
};
