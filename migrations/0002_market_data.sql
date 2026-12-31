-- Phase 1 market-data storage. Additive migration; Phase 0 tables are untouched.
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS tokens (
  mint_address TEXT PRIMARY KEY NOT NULL,
  chain_id TEXT NOT NULL DEFAULT 'solana' CHECK (chain_id = 'solana'),
  name TEXT,
  symbol TEXT,
  decimals INTEGER CHECK (decimals IS NULL OR (decimals >= 0 AND decimals <= 255)),
  token_program TEXT,
  first_seen_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  metadata_json TEXT,
  validation_status TEXT NOT NULL DEFAULT 'unverified'
    CHECK (validation_status IN ('unverified', 'valid', 'invalid', 'unavailable')),
  validated_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS tokens_last_seen_idx ON tokens(last_seen_at DESC);
CREATE INDEX IF NOT EXISTS tokens_validation_idx ON tokens(validation_status, last_seen_at DESC);

CREATE TABLE IF NOT EXISTS pools (
  pool_address TEXT PRIMARY KEY NOT NULL,
  chain_id TEXT NOT NULL DEFAULT 'solana' CHECK (chain_id = 'solana'),
  dex_id TEXT,
  name TEXT,
  base_mint TEXT NOT NULL,
  quote_mint TEXT NOT NULL,
  created_at_source TEXT,
  first_seen_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive', 'unknown')),
  metadata_json TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS pools_base_mint_idx ON pools(base_mint, last_seen_at DESC);
CREATE INDEX IF NOT EXISTS pools_quote_mint_idx ON pools(quote_mint, last_seen_at DESC);
CREATE INDEX IF NOT EXISTS pools_liquidity_lookup_idx ON pools(last_seen_at DESC);

CREATE TABLE IF NOT EXISTS token_sources (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  mint_address TEXT NOT NULL REFERENCES tokens(mint_address) ON DELETE CASCADE,
  provider TEXT NOT NULL,
  discovery_type TEXT NOT NULL,
  is_promoted INTEGER NOT NULL DEFAULT 0 CHECK (is_promoted IN (0, 1)),
  first_detected_at TEXT NOT NULL,
  last_detected_at TEXT NOT NULL,
  metadata_json TEXT,
  UNIQUE (mint_address, provider, discovery_type)
);

CREATE INDEX IF NOT EXISTS token_sources_provider_idx ON token_sources(provider, last_detected_at DESC);
CREATE INDEX IF NOT EXISTS token_sources_promoted_idx ON token_sources(is_promoted, last_detected_at DESC);

CREATE TABLE IF NOT EXISTS token_pools (
  mint_address TEXT NOT NULL REFERENCES tokens(mint_address) ON DELETE CASCADE,
  pool_address TEXT NOT NULL REFERENCES pools(pool_address) ON DELETE CASCADE,
  is_primary INTEGER NOT NULL DEFAULT 0 CHECK (is_primary IN (0, 1)),
  primary_reason TEXT,
  linked_at TEXT NOT NULL,
  PRIMARY KEY (mint_address, pool_address)
);

CREATE INDEX IF NOT EXISTS token_pools_primary_idx ON token_pools(mint_address, is_primary);

CREATE TABLE IF NOT EXISTS market_observations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  mint_address TEXT NOT NULL REFERENCES tokens(mint_address) ON DELETE CASCADE,
  pool_address TEXT REFERENCES pools(pool_address) ON DELETE SET NULL,
  provider TEXT NOT NULL,
  price_usd TEXT,
  liquidity_usd TEXT,
  market_cap_usd TEXT,
  fdv_usd TEXT,
  volume_json TEXT,
  transactions_json TEXT,
  price_changes_json TEXT,
  block_id INTEGER,
  source_timestamp TEXT,
  fetched_at TEXT NOT NULL,
  quality_status TEXT NOT NULL CHECK (quality_status IN ('valid', 'partial', 'stale', 'conflicted', 'invalid', 'unavailable')),
  quality_flags_json TEXT NOT NULL DEFAULT '[]',
  raw_payload_json TEXT
);

CREATE INDEX IF NOT EXISTS market_observations_mint_fetched_idx ON market_observations(mint_address, fetched_at DESC);
CREATE INDEX IF NOT EXISTS market_observations_pool_fetched_idx ON market_observations(pool_address, fetched_at DESC);
CREATE INDEX IF NOT EXISTS market_observations_provider_fetched_idx ON market_observations(provider, fetched_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS market_observations_idempotent_idx ON market_observations(mint_address, provider, IFNULL(pool_address, ''), fetched_at);

CREATE TABLE IF NOT EXISTS price_discrepancies (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  mint_address TEXT NOT NULL REFERENCES tokens(mint_address) ON DELETE CASCADE,
  provider_a TEXT NOT NULL,
  provider_b TEXT NOT NULL,
  price_a TEXT NOT NULL,
  price_b TEXT NOT NULL,
  difference_percent REAL NOT NULL,
  observation_a_id INTEGER REFERENCES market_observations(id) ON DELETE SET NULL,
  observation_b_id INTEGER REFERENCES market_observations(id) ON DELETE SET NULL,
  observed_at TEXT NOT NULL,
  threshold_percent REAL NOT NULL,
  UNIQUE (mint_address, provider_a, provider_b, observation_a_id, observation_b_id)
);

CREATE INDEX IF NOT EXISTS price_discrepancies_mint_idx ON price_discrepancies(mint_address, observed_at DESC);

CREATE TABLE IF NOT EXISTS market_snapshots (
  id TEXT PRIMARY KEY NOT NULL,
  ingestion_run_id TEXT NOT NULL,
  mint_address TEXT NOT NULL REFERENCES tokens(mint_address) ON DELETE CASCADE,
  pool_address TEXT REFERENCES pools(pool_address) ON DELETE SET NULL,
  captured_at TEXT NOT NULL,
  snapshot_schema_version TEXT NOT NULL DEFAULT '1.0',
  market_json TEXT NOT NULL,
  provenance_json TEXT NOT NULL,
  source_observations_json TEXT NOT NULL DEFAULT '[]',
  onchain_validation_json TEXT,
  quality_status TEXT NOT NULL CHECK (quality_status IN ('valid', 'partial', 'stale', 'conflicted', 'invalid', 'unavailable')),
  quality_flags_json TEXT NOT NULL DEFAULT '[]'
);

CREATE INDEX IF NOT EXISTS market_snapshots_mint_captured_idx ON market_snapshots(mint_address, captured_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS market_snapshots_run_token_idx ON market_snapshots(ingestion_run_id, mint_address);

CREATE TABLE IF NOT EXISTS ohlcv_candles (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  pool_address TEXT NOT NULL REFERENCES pools(pool_address) ON DELETE CASCADE,
  mint_address TEXT NOT NULL REFERENCES tokens(mint_address) ON DELETE CASCADE,
  provider TEXT NOT NULL,
  timeframe TEXT NOT NULL CHECK (timeframe IN ('minute_1', 'minute_5', 'minute_15', 'hour_1', 'hour_4', 'day_1')),
  timestamp INTEGER NOT NULL,
  open TEXT NOT NULL,
  high TEXT NOT NULL,
  low TEXT NOT NULL,
  close TEXT NOT NULL,
  volume TEXT NOT NULL,
  fetched_at TEXT NOT NULL,
  quality_status TEXT NOT NULL CHECK (quality_status IN ('valid', 'partial', 'stale', 'conflicted', 'invalid', 'unavailable')),
  UNIQUE (pool_address, mint_address, provider, timeframe, timestamp)
);

CREATE INDEX IF NOT EXISTS ohlcv_pool_time_idx ON ohlcv_candles(pool_address, mint_address, timeframe, timestamp DESC);

CREATE TABLE IF NOT EXISTS provider_cache (
  cache_key TEXT PRIMARY KEY NOT NULL,
  provider TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  fetched_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  status_code INTEGER,
  etag TEXT,
  last_modified TEXT
);

CREATE INDEX IF NOT EXISTS provider_cache_expiry_idx ON provider_cache(expires_at);

CREATE TABLE IF NOT EXISTS ingestion_runs (
  id TEXT PRIMARY KEY NOT NULL,
  job_type TEXT NOT NULL,
  started_at TEXT NOT NULL,
  completed_at TEXT,
  status TEXT NOT NULL CHECK (status IN ('running', 'completed', 'partial', 'failed', 'skipped')),
  providers_used TEXT NOT NULL DEFAULT '[]',
  tokens_discovered INTEGER NOT NULL DEFAULT 0,
  pools_discovered INTEGER NOT NULL DEFAULT 0,
  observations_saved INTEGER NOT NULL DEFAULT 0,
  candles_saved INTEGER NOT NULL DEFAULT 0,
  errors_count INTEGER NOT NULL DEFAULT 0,
  summary_json TEXT
);

CREATE INDEX IF NOT EXISTS ingestion_runs_started_idx ON ingestion_runs(started_at DESC);
CREATE INDEX IF NOT EXISTS ingestion_runs_status_idx ON ingestion_runs(status, started_at DESC);

CREATE TABLE IF NOT EXISTS provider_usage (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  provider TEXT NOT NULL,
  endpoint TEXT NOT NULL,
  time_bucket TEXT NOT NULL,
  requests_count INTEGER NOT NULL DEFAULT 0,
  errors_count INTEGER NOT NULL DEFAULT 0,
  rate_limit_count INTEGER NOT NULL DEFAULT 0,
  last_request_at TEXT,
  credits_used INTEGER,
  UNIQUE (provider, endpoint, time_bucket)
);

CREATE INDEX IF NOT EXISTS provider_usage_bucket_idx ON provider_usage(time_bucket DESC);

CREATE TABLE IF NOT EXISTS provider_health (
  provider TEXT PRIMARY KEY NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
  status TEXT NOT NULL DEFAULT 'unknown'
    CHECK (status IN ('healthy', 'degraded', 'disabled', 'missing_credentials', 'rate_limited', 'unavailable')),
  last_request_at TEXT,
  last_success_at TEXT,
  last_error_at TEXT,
  last_status_code INTEGER,
  last_error_code TEXT,
  consecutive_errors INTEGER NOT NULL DEFAULT 0,
  cooldown_until TEXT,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS provider_token_status (
  mint_address TEXT NOT NULL REFERENCES tokens(mint_address) ON DELETE CASCADE,
  provider TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('available', 'omitted', 'error', 'unavailable')),
  reason TEXT,
  checked_at TEXT NOT NULL,
  PRIMARY KEY (mint_address, provider, checked_at)
);

CREATE INDEX IF NOT EXISTS provider_token_status_mint_idx ON provider_token_status(mint_address, provider, checked_at DESC);

CREATE TABLE IF NOT EXISTS ingestion_locks (
  lock_key TEXT PRIMARY KEY NOT NULL,
  owner_id TEXT NOT NULL,
  locked_at TEXT NOT NULL,
  lease_expires_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS api_rate_limits (
  client_hash TEXT NOT NULL,
  route_key TEXT NOT NULL,
  time_bucket TEXT NOT NULL,
  request_count INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (client_hash, route_key, time_bucket)
);

CREATE INDEX IF NOT EXISTS api_rate_limits_bucket_idx ON api_rate_limits(time_bucket);

-- Intentionally no historical OHLCV interpolation. Only provider observations are persisted.
