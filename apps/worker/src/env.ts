export interface WorkerEnv {
  Bindings: {
    DB: D1Database;
    AI?: Ai;
    APP_ENV: string;
    APP_VERSION: string;
    ALLOWED_ORIGINS: string;
    JUPITER_API_KEY?: string;
    HELIUS_API_KEY?: string;
    DATA_DISCOVERY_ENABLED?: string;
    DATA_INGESTION_ENABLED?: string;
    DEX_SCREENER_ENABLED?: string;
    GECKOTERMINAL_ENABLED?: string;
    JUPITER_ENABLED?: string;
    HELIUS_ENABLED?: string;
    DATA_MAX_CANDIDATES_PER_RUN?: string;
    DATA_MAX_POOLS_PER_RUN?: string;
    DATA_MAX_HELIUS_VALIDATIONS_PER_RUN?: string;
    DATA_MIN_PRIMARY_POOL_LIQUIDITY_USD?: string;
    PRICE_CONFLICT_THRESHOLD_PERCENT?: string;
    DEX_SCREENER_CACHE_TTL_SECONDS?: string;
    GECKOTERMINAL_CACHE_TTL_SECONDS?: string;
    GECKOTERMINAL_MAX_DISCOVERY_PAGES?: string;
    JUPITER_CACHE_TTL_SECONDS?: string;
    HELIUS_CACHE_TTL_SECONDS?: string;
    DATA_PROVIDER_TIMEOUT_MS?: string;
    DATA_CACHE_RETENTION_DAYS?: string;
    DATA_OBSERVATION_RETENTION_DAYS?: string;
    DATA_USAGE_RETENTION_DAYS?: string;
    DATA_RUN_RETENTION_DAYS?: string;
    DATA_EVENT_RETENTION_DAYS?: string;
  };
  Variables: {
    requestId: string;
  };
}
