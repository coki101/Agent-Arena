import type {
  IngestionRunSummary,
  MarketDataProvider,
  OhlcvCandle,
  ProviderOperationalStatus,
  ProviderStatus,
  TokenDetail,
  TokenListItem,
} from '@agent-arena/shared';
import type { MarketDataConfig } from './config.js';
import type {
  DiscoveryCandidate,
  NormalizedCandle,
  NormalizedObservation,
  NormalizedPool,
} from './types.js';
import { finiteNumber } from './normalizers/numbers.js';

interface CacheRow {
  payload_json: string;
  fetched_at: string;
  expires_at: string;
  status_code: number | null;
  etag: string | null;
  last_modified: string | null;
}

interface HealthRow {
  provider: string;
  status: ProviderOperationalStatus;
  last_request_at: string | null;
  last_success_at: string | null;
  last_error_at: string | null;
  last_status_code: number | null;
  last_error_code: string | null;
  consecutive_errors: number;
  cooldown_until: string | null;
}

const safeJson = <T>(value: string | null | undefined, fallback: T): T => {
  if (!value) return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
};

const dateIso = (value: string | null | undefined): string | null => {
  if (!value) return null;
  const time = Date.parse(value);
  return Number.isFinite(time) ? new Date(time).toISOString() : null;
};

const toNullableNumber = (value: unknown): number | null => {
  if (value === null || value === undefined) return null;
  return finiteNumber(value);
};

interface SnapshotRow {
  id: string;
  pool_address: string | null;
  captured_at: string;
  snapshot_schema_version: string;
  market_json: string;
  provenance_json: string;
  source_observations_json: string;
  onchain_validation_json: string | null;
  quality_status: string;
  quality_flags_json: string;
}

const mapSnapshotRow = (row: SnapshotRow): Record<string, unknown> => ({
  id: row.id,
  schemaVersion: row.snapshot_schema_version,
  poolAddress: row.pool_address,
  capturedAt: row.captured_at,
  market: safeJson<Record<string, unknown>>(row.market_json, {}),
  provenance: safeJson<Record<string, unknown>>(row.provenance_json, {}),
  sourceObservations: safeJson<unknown[]>(row.source_observations_json, []),
  onChainValidation: row.onchain_validation_json
    ? safeJson<Record<string, unknown> | null>(row.onchain_validation_json, null)
    : null,
  qualityStatus: row.quality_status,
  qualityFlags: safeJson<string[]>(row.quality_flags_json, []),
});

export class MarketDataRepository {
  constructor(private readonly db: D1Database) {}

  async getCache(cacheKey: string): Promise<{
    payload: unknown;
    fetchedAt: string;
    expiresAt: string;
    statusCode: number | null;
    fresh: boolean;
  } | null> {
    const row = await this.db
      .prepare('SELECT payload_json, fetched_at, expires_at, status_code FROM provider_cache WHERE cache_key = ?')
      .bind(cacheKey)
      .first<CacheRow>();
    if (!row) return null;

    let payload: unknown;
    try {
      payload = JSON.parse(row.payload_json);
    } catch {
      return null;
    }

    return {
      payload,
      fetchedAt: row.fetched_at,
      expiresAt: row.expires_at,
      statusCode: row.status_code,
      fresh: Date.parse(row.expires_at) > Date.now(),
    };
  }

  async setCache(input: {
    cacheKey: string;
    provider: MarketDataProvider;
    payload: unknown;
    fetchedAt: string;
    expiresAt: string;
    statusCode: number;
    etag?: string | null;
    lastModified?: string | null;
  }): Promise<void> {
    await this.db.prepare(`
      INSERT INTO provider_cache
        (cache_key, provider, payload_json, fetched_at, expires_at, status_code, etag, last_modified)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(cache_key) DO UPDATE SET
        provider = excluded.provider,
        payload_json = excluded.payload_json,
        fetched_at = excluded.fetched_at,
        expires_at = excluded.expires_at,
        status_code = excluded.status_code,
        etag = excluded.etag,
        last_modified = excluded.last_modified
    `).bind(
      input.cacheKey,
      input.provider,
      JSON.stringify(input.payload),
      input.fetchedAt,
      input.expiresAt,
      input.statusCode,
      input.etag ?? null,
      input.lastModified ?? null,
    ).run();
  }

  async consumeBudget(input: {
    provider: MarketDataProvider;
    endpoint: string;
    bucketSeconds: number;
    maxRequests: number;
    nowMs?: number;
  }): Promise<boolean> {
    const now = input.nowMs ?? Date.now();
    const bucketMs = input.bucketSeconds * 1000;
    const bucketStart = Math.floor(now / bucketMs) * bucketMs;
    const bucket = new Date(bucketStart).toISOString();
    const timestamp = new Date(now).toISOString();

    const row = await this.db.prepare(`
      INSERT INTO provider_usage
        (provider, endpoint, time_bucket, requests_count, errors_count, rate_limit_count, last_request_at)
      VALUES (?, ?, ?, 1, 0, 0, ?)
      ON CONFLICT(provider, endpoint, time_bucket) DO UPDATE SET
        requests_count = provider_usage.requests_count + 1,
        last_request_at = excluded.last_request_at
      WHERE provider_usage.requests_count < ?
      RETURNING requests_count
    `).bind(input.provider, input.endpoint, bucket, timestamp, input.maxRequests)
      .first<{ requests_count: number }>();

    return row !== null;
  }

  async incrementUsageError(provider: MarketDataProvider, endpoint: string, rateLimited = false): Promise<void> {
    const bucket = new Date(Math.floor(Date.now() / 60_000) * 60_000).toISOString();
    const timestamp = new Date().toISOString();
    await this.db.prepare(`
      INSERT INTO provider_usage
        (provider, endpoint, time_bucket, requests_count, errors_count, rate_limit_count, last_request_at)
      VALUES (?, ?, ?, 0, 1, ?, ?)
      ON CONFLICT(provider, endpoint, time_bucket) DO UPDATE SET
        errors_count = provider_usage.errors_count + 1,
        rate_limit_count = provider_usage.rate_limit_count + excluded.rate_limit_count
    `).bind(provider, endpoint, bucket, rateLimited ? 1 : 0, timestamp).run();
  }

  async getProviderHealth(provider: MarketDataProvider): Promise<HealthRow | null> {
    return this.db.prepare('SELECT * FROM provider_health WHERE provider = ?')
      .bind(provider).first<HealthRow>();
  }

  async setProviderHealth(input: {
    provider: MarketDataProvider;
    enabled: boolean;
    status: ProviderOperationalStatus;
    statusCode?: number | null;
    errorCode?: string | null;
    cooldownUntil?: string | null;
    success?: boolean;
  }): Promise<void> {
    const now = new Date().toISOString();
    await this.db.prepare(`
      INSERT INTO provider_health (
        provider, enabled, status, last_request_at, last_success_at, last_error_at,
        last_status_code, last_error_code, consecutive_errors, cooldown_until, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(provider) DO UPDATE SET
        enabled = excluded.enabled,
        status = excluded.status,
        last_request_at = COALESCE(excluded.last_request_at, provider_health.last_request_at),
        last_success_at = COALESCE(excluded.last_success_at, provider_health.last_success_at),
        last_error_at = COALESCE(excluded.last_error_at, provider_health.last_error_at),
        last_status_code = excluded.last_status_code,
        last_error_code = excluded.last_error_code,
        consecutive_errors = CASE
          WHEN ? = 1 THEN 0
          WHEN ? = 2 THEN provider_health.consecutive_errors + 1
          ELSE provider_health.consecutive_errors
        END,
        cooldown_until = CASE WHEN ? = 1 THEN NULL ELSE COALESCE(excluded.cooldown_until, provider_health.cooldown_until) END,
        updated_at = excluded.updated_at
    `).bind(
      input.provider,
      input.enabled ? 1 : 0,
      input.status,
      now,
      input.success ? now : null,
      input.success ? null : now,
      input.statusCode ?? null,
      input.errorCode ?? null,
      input.success ? 0 : 1,
      input.cooldownUntil ?? null,
      now,
      input.success ? 1 : 0,
      input.success ? 0 : 2,
      input.success ? 1 : 0,
    ).run();
  }

  async providerStatuses(
    config: MarketDataConfig,
  ): Promise<ProviderStatus[]> {
    const providers: MarketDataProvider[] = ['dexscreener', 'geckoterminal', 'jupiter', 'helius'];
    const healthRows = await this.db.prepare('SELECT * FROM provider_health')
      .all<HealthRow>();
    const health = new Map((healthRows.results ?? []).map((row) => [row.provider, row]));

    const usageRows = await this.db.prepare(`
      SELECT provider,
        COALESCE(SUM(requests_count), 0) AS requests_count,
        COALESCE(SUM(rate_limit_count), 0) AS rate_limit_count
      FROM provider_usage
      WHERE time_bucket >= ? AND endpoint <> '__global__'
      GROUP BY provider
    `).bind(new Date(Date.now() - 3_600_000).toISOString()).all<{
      provider: MarketDataProvider;
      requests_count: number;
      rate_limit_count: number;
    }>();
    const usage = new Map((usageRows.results ?? []).map((row) => [row.provider, row]));
    const providerConfig = config.providers;

    return providers.map((provider) => {
      const row = health.get(provider);
      const enabled = providerConfig[provider].enabled;
      const credentials = provider === 'helius'
        ? (providerConfig.helius.apiKey ? 'present' : 'missing')
        : provider === 'jupiter'
          ? (providerConfig.jupiter.apiKey ? 'present' : 'not_required')
          : 'not_required';
      const defaultStatus: ProviderOperationalStatus = provider === 'helius' && credentials === 'missing'
        ? 'missing_credentials'
        : !enabled
          ? 'disabled'
          : 'unknown';
      const usageRow = usage.get(provider);
      return {
        provider,
        enabled,
        status: provider === 'helius' && credentials === 'missing'
          ? 'missing_credentials'
          : !enabled
            ? 'disabled'
            : row?.status ?? defaultStatus,
        credentials,
        lastRequestAt: dateIso(row?.last_request_at),
        lastSuccessAt: dateIso(row?.last_success_at),
        lastErrorAt: dateIso(row?.last_error_at),
        lastStatusCode: row?.last_status_code ?? null,
        lastErrorCode: row?.last_error_code ?? null,
        consecutiveErrors: row?.consecutive_errors ?? 0,
        cooldownUntil: dateIso(row?.cooldown_until),
        requestsLastHour: usageRow?.requests_count ?? 0,
        rateLimitsLastHour: usageRow?.rate_limit_count ?? 0,
      };
    });
  }

  async upsertCandidates(candidates: DiscoveryCandidate[], timestamp: string): Promise<void> {
    const statements: D1PreparedStatement[] = [];
    for (const candidate of candidates) {
      statements.push(this.db.prepare(`
        INSERT INTO tokens (
          mint_address, chain_id, name, symbol, first_seen_at, last_seen_at,
          metadata_json, validation_status, created_at, updated_at
        ) VALUES (?, 'solana', ?, ?, ?, ?, ?, 'unverified', ?, ?)
        ON CONFLICT(mint_address) DO UPDATE SET
          name = COALESCE(excluded.name, tokens.name),
          symbol = COALESCE(excluded.symbol, tokens.symbol),
          last_seen_at = excluded.last_seen_at,
          metadata_json = COALESCE(excluded.metadata_json, tokens.metadata_json),
          updated_at = excluded.updated_at
      `).bind(
        candidate.mintAddress, candidate.name, candidate.symbol, timestamp, timestamp,
        JSON.stringify(candidate.metadata), timestamp, timestamp,
      ));
      statements.push(this.db.prepare(`
        INSERT INTO token_sources (
          mint_address, provider, discovery_type, is_promoted,
          first_detected_at, last_detected_at, metadata_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(mint_address, provider, discovery_type) DO UPDATE SET
          is_promoted = MAX(token_sources.is_promoted, excluded.is_promoted),
          last_detected_at = excluded.last_detected_at,
          metadata_json = excluded.metadata_json
      `).bind(
        candidate.mintAddress, candidate.provider, candidate.discoveryType,
        candidate.isPromoted ? 1 : 0, timestamp, timestamp, JSON.stringify(candidate.metadata),
      ));
    }
    for (let offset = 0; offset < statements.length; offset += 40) {
      await this.db.batch(statements.slice(offset, offset + 40));
    }
  }

  async upsertPools(pools: NormalizedPool[], timestamp: string): Promise<void> {
    const statements = pools.map((pool) => this.db.prepare(`
      INSERT INTO pools (
        pool_address, chain_id, dex_id, name, base_mint, quote_mint,
        created_at_source, first_seen_at, last_seen_at, status, metadata_json, created_at, updated_at
      ) VALUES (?, 'solana', ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?)
      ON CONFLICT(pool_address) DO UPDATE SET
        dex_id = COALESCE(excluded.dex_id, pools.dex_id),
        name = COALESCE(excluded.name, pools.name),
        base_mint = excluded.base_mint,
        quote_mint = excluded.quote_mint,
        created_at_source = COALESCE(excluded.created_at_source, pools.created_at_source),
        last_seen_at = excluded.last_seen_at,
        status = 'active',
        metadata_json = excluded.metadata_json,
        updated_at = excluded.updated_at
    `).bind(
      pool.address, pool.dexId, pool.name, pool.baseMint, pool.quoteMint, pool.createdAt,
      timestamp, timestamp, JSON.stringify(pool.metadata), timestamp, timestamp,
    ));
    for (let offset = 0; offset < statements.length; offset += 40) {
      await this.db.batch(statements.slice(offset, offset + 40));
    }
  }

  async linkTokenPools(
    links: Array<{ mintAddress: string; poolAddress: string }>,
    timestamp: string,
  ): Promise<void> {
    const uniqueLinks = new Map(links.map((link) => [`${link.mintAddress}:${link.poolAddress}`, link]));
    const statements = [...uniqueLinks.values()].map((link) => this.db.prepare(`
      INSERT INTO token_pools (mint_address, pool_address, is_primary, primary_reason, linked_at)
      VALUES (?, ?, 0, NULL, ?)
      ON CONFLICT(mint_address, pool_address) DO NOTHING
    `).bind(link.mintAddress, link.poolAddress, timestamp));
    for (let offset = 0; offset < statements.length; offset += 40) {
      await this.db.batch(statements.slice(offset, offset + 40));
    }
  }

  async insertObservations(observations: NormalizedObservation[]): Promise<Map<string, number>> {
    const ids = new Map<string, number>();
    for (let offset = 0; offset < observations.length; offset += 20) {
      const chunk = observations.slice(offset, offset + 20);
      const results = await this.db.batch(chunk.map((observation) => this.db.prepare(`
        INSERT INTO market_observations (
          mint_address, pool_address, provider, price_usd, liquidity_usd, market_cap_usd,
          fdv_usd, volume_json, transactions_json, price_changes_json, block_id,
          source_timestamp, fetched_at, quality_status, quality_flags_json, raw_payload_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT DO NOTHING
        RETURNING id
      `).bind(
        observation.mintAddress,
        observation.poolAddress,
        observation.provider,
        observation.priceUsdRaw ?? (observation.priceUsd === null ? null : String(observation.priceUsd)),
        observation.liquidityUsd === null ? null : String(observation.liquidityUsd),
        observation.marketCapUsd === null ? null : String(observation.marketCapUsd),
        observation.fdvUsd === null ? null : String(observation.fdvUsd),
        JSON.stringify(observation.volume),
        JSON.stringify(observation.transactions),
        JSON.stringify(observation.priceChanges),
        observation.blockId,
        observation.sourceTimestamp,
        observation.fetchedAt,
        observation.qualityStatus,
        JSON.stringify(observation.qualityFlags),
        JSON.stringify(observation.rawPayload),
      )));
      const missing: NormalizedObservation[] = [];
      for (let index = 0; index < chunk.length; index += 1) {
        const observation = chunk[index];
        const rows = results[index]?.results as Array<{ id?: number }> | undefined;
        const id = rows?.[0]?.id;
        if (!observation) continue;
        if (typeof id === 'number') {
          ids.set(`${observation.mintAddress}:${observation.provider}:${observation.poolAddress ?? 'none'}`, id);
        } else {
          missing.push(observation);
        }
      }
      if (missing.length > 0) {
        const existing = await this.db.batch(missing.map((observation) => this.db.prepare(`
          SELECT id FROM market_observations
          WHERE mint_address = ? AND provider = ?
            AND IFNULL(pool_address, '') = IFNULL(?, '')
            AND fetched_at = ?
          LIMIT 1
        `).bind(
          observation.mintAddress,
          observation.provider,
          observation.poolAddress,
          observation.fetchedAt,
        )));
        for (let index = 0; index < missing.length; index += 1) {
          const observation = missing[index];
          const row = existing[index]?.results?.[0] as { id?: number } | undefined;
          if (observation && typeof row?.id === 'number') {
            ids.set(`${observation.mintAddress}:${observation.provider}:${observation.poolAddress ?? 'none'}`, row.id);
          }
        }
      }
    }
    return ids;
  }

  async primaryPools(limit: number): Promise<Array<{
    mintAddress: string;
    poolAddress: string;
    tokenSide: 'base' | 'quote';
  }>> {
    const rows = await this.db.prepare(`
      SELECT tp.mint_address, tp.pool_address,
        CASE WHEN p.base_mint = tp.mint_address THEN 'base' ELSE 'quote' END AS token_side
      FROM token_pools tp
      JOIN pools p ON p.pool_address = tp.pool_address
      WHERE tp.is_primary = 1 AND p.status = 'active'
      ORDER BY p.last_seen_at DESC, tp.mint_address ASC
      LIMIT ?
    `).bind(limit).all<{ mint_address: string; pool_address: string; token_side: 'base' | 'quote' }>();
    return (rows.results ?? []).map((row) => ({
      mintAddress: row.mint_address,
      poolAddress: row.pool_address,
      tokenSide: row.token_side,
    }));
  }

  async recentTokenRecords(limit: number): Promise<Array<{
    mintAddress: string;
    name: string | null;
    symbol: string | null;
    decimals: number | null;
  }>> {
    const rows = await this.db.prepare(`
      SELECT mint_address, name, symbol, decimals FROM tokens
      ORDER BY last_seen_at DESC
      LIMIT ?
    `).bind(limit).all<{
      mint_address: string; name: string | null; symbol: string | null; decimals: number | null;
    }>();
    return (rows.results ?? []).map((row) => ({
      mintAddress: row.mint_address,
      name: row.name,
      symbol: row.symbol,
      decimals: row.decimals,
    }));
  }

  async latestObservation(
    mintAddress: string,
    provider: MarketDataProvider,
    poolAddress?: string,
  ): Promise<(NormalizedObservation & { id: number }) | null> {
    const poolFilter = poolAddress === undefined ? '' : ' AND pool_address = ?';
    const values = poolAddress === undefined ? [mintAddress, provider] : [mintAddress, provider, poolAddress];
    const row = await this.db.prepare(`
      SELECT id, mint_address, pool_address, provider, price_usd, liquidity_usd, market_cap_usd,
        fdv_usd, volume_json, transactions_json, price_changes_json, block_id,
        source_timestamp, fetched_at, quality_status, quality_flags_json, raw_payload_json
      FROM market_observations
      WHERE mint_address = ? AND provider = ? ${poolFilter}
      ORDER BY fetched_at DESC, id DESC
      LIMIT 1
    `).bind(...values).first<{
      id: number; mint_address: string; pool_address: string | null; provider: MarketDataProvider;
      price_usd: string | null; liquidity_usd: string | null; market_cap_usd: string | null;
      fdv_usd: string | null; volume_json: string | null; transactions_json: string | null;
      price_changes_json: string | null; block_id: number | null; source_timestamp: string | null;
      fetched_at: string; quality_status: NormalizedObservation['qualityStatus'];
      quality_flags_json: string | null; raw_payload_json: string | null;
    }>();
    if (!row) return null;
    return {
      id: row.id,
      mintAddress: row.mint_address,
      poolAddress: row.pool_address,
      provider: row.provider,
      priceUsd: toNullableNumber(row.price_usd),
      priceUsdRaw: row.price_usd,
      liquidityUsd: toNullableNumber(row.liquidity_usd),
      marketCapUsd: toNullableNumber(row.market_cap_usd),
      fdvUsd: toNullableNumber(row.fdv_usd),
      volume: safeJson(row.volume_json, { m5: null, h1: null, h6: null, h24: null }),
      transactions: safeJson(row.transactions_json, {}),
      priceChanges: safeJson(row.price_changes_json, {}),
      blockId: row.block_id,
      sourceTimestamp: row.source_timestamp,
      fetchedAt: row.fetched_at,
      qualityStatus: row.quality_status,
      qualityFlags: safeJson(row.quality_flags_json, []),
      rawPayload: safeJson(row.raw_payload_json, null),
    };
  }

  async recentTokenMints(limit: number): Promise<string[]> {
    const rows = await this.db.prepare(`
      SELECT mint_address FROM tokens
      ORDER BY last_seen_at DESC
      LIMIT ?
    `).bind(limit).all<{ mint_address: string }>();
    return (rows.results ?? []).map((row) => row.mint_address);
  }

  async primaryPoolForMint(mintAddress: string): Promise<{
    poolAddress: string;
    dexId: string | null;
    baseMint: string;
    quoteMint: string;
    createdAt: string | null;
    primaryReason: string | null;
  } | null> {
    const row = await this.db.prepare(`
      SELECT tp.pool_address, tp.primary_reason, p.dex_id, p.base_mint, p.quote_mint, p.created_at_source
      FROM token_pools tp JOIN pools p ON p.pool_address = tp.pool_address
      WHERE tp.mint_address = ? AND tp.is_primary = 1
      LIMIT 1
    `).bind(mintAddress).first<{
      pool_address: string; primary_reason: string | null; dex_id: string | null;
      base_mint: string; quote_mint: string; created_at_source: string | null;
    }>();
    return row ? {
      poolAddress: row.pool_address,
      dexId: row.dex_id,
      baseMint: row.base_mint,
      quoteMint: row.quote_mint,
      createdAt: row.created_at_source,
      primaryReason: row.primary_reason,
    } : null;
  }


  async primaryPoolDataForMint(mintAddress: string): Promise<{
    pool: NormalizedPool;
    observations: NormalizedObservation[];
  } | null> {
    const primary = await this.primaryPoolForMint(mintAddress);
    if (!primary) return null;

    const [dexObservation, geckoObservation] = await Promise.all([
      this.latestObservation(mintAddress, 'dexscreener', primary.poolAddress),
      this.latestObservation(mintAddress, 'geckoterminal', primary.poolAddress),
    ]);
    const fetchedObservations = [dexObservation, geckoObservation]
      .filter((item): item is NormalizedObservation & { id: number } => item !== null)
      .map((item) => {
        const ageMs = Date.now() - Date.parse(item.fetchedAt);
        if (!Number.isFinite(ageMs) || ageMs > 15 * 60_000) {
          return {
            ...item,
            qualityStatus: 'stale' as const,
            qualityFlags: [...item.qualityFlags, 'STALE_PRIMARY_POOL_OBSERVATION'],
          };
        }
        return item;
      });

    const latest = [...fetchedObservations]
      .filter((item) =>
        item.liquidityUsd !== null &&
        item.qualityStatus !== 'stale' &&
        item.qualityStatus !== 'invalid' &&
        item.qualityStatus !== 'unavailable'
      )
      .sort((a, b) => Date.parse(b.fetchedAt) - Date.parse(a.fetchedAt))[0];

    return {
      pool: {
        address: primary.poolAddress,
        dexId: primary.dexId,
        name: null,
        baseMint: primary.baseMint,
        quoteMint: primary.quoteMint,
        baseName: null,
        baseSymbol: null,
        quoteName: null,
        quoteSymbol: null,
        createdAt: primary.createdAt,
        liquidityUsd: latest?.liquidityUsd ?? null,
        marketCapUsd: latest?.marketCapUsd ?? null,
        fdvUsd: latest?.fdvUsd ?? null,
        metadata: {
          source: 'stored_primary_pool',
          primaryReason: primary.primaryReason,
          fetchedAt: latest?.fetchedAt ?? null,
        },
      },
      observations: fetchedObservations,
    };
  }

  async poolHasMint(poolAddress: string, mintAddress: string): Promise<boolean> {
    const row = await this.db.prepare(`
      SELECT 1 AS found FROM pools
      WHERE pool_address = ? AND (base_mint = ? OR quote_mint = ?)
      LIMIT 1
    `).bind(poolAddress, mintAddress, mintAddress).first<{ found: number }>();
    return row !== null;
  }

  async poolBaseMint(poolAddress: string): Promise<string | null> {
    const row = await this.db.prepare('SELECT base_mint FROM pools WHERE pool_address = ?')
      .bind(poolAddress).first<{ base_mint: string }>();
    return row?.base_mint ?? null;
  }

  async getLatestSnapshot(mintAddress: string): Promise<Record<string, unknown> | null> {
    const row = await this.db.prepare(`
      SELECT id, pool_address, captured_at, snapshot_schema_version, market_json, provenance_json,
        source_observations_json, onchain_validation_json, quality_status, quality_flags_json
      FROM market_snapshots
      WHERE mint_address = ?
      ORDER BY captured_at DESC, id DESC
      LIMIT 1
    `).bind(mintAddress).first<SnapshotRow>();
    return row ? mapSnapshotRow(row) : null;
  }

  async snapshots(
    mintAddress: string,
    limit: number,
    offset: number,
  ): Promise<{ items: Array<Record<string, unknown>>; total: number }> {
    const [count, rows] = await Promise.all([
      this.db.prepare('SELECT COUNT(*) AS count FROM market_snapshots WHERE mint_address = ?')
        .bind(mintAddress).first<{ count: number }>(),
      this.db.prepare(`
        SELECT id, pool_address, captured_at, snapshot_schema_version, market_json, provenance_json,
          source_observations_json, onchain_validation_json, quality_status, quality_flags_json
        FROM market_snapshots
        WHERE mint_address = ?
        ORDER BY captured_at DESC, id DESC
        LIMIT ? OFFSET ?
      `).bind(mintAddress, limit, offset).all<SnapshotRow>(),
    ]);
    return {
      items: (rows.results ?? []).map(mapSnapshotRow),
      total: count?.count ?? 0,
    };
  }

  async tokenOnChainValidation(mintAddress: string): Promise<{
    validationStatus: TokenDetail['token']['validationStatus'];
    tokenProgram: string | null;
    decimals: number | null;
    validatedAt: string | null;
    supplyRaw: string | null;
    mintAuthority: string | null;
    freezeAuthority: string | null;
    reason: string | null;
  }> {
    const row = await this.db.prepare(`
      SELECT token_program, decimals, validation_status, validated_at, metadata_json
      FROM tokens WHERE mint_address = ?
    `).bind(mintAddress).first<{
      token_program: string | null;
      decimals: number | null;
      validation_status: TokenDetail['token']['validationStatus'];
      validated_at: string | null;
      metadata_json: string | null;
    }>();
    const metadata = safeJson<Record<string, unknown>>(row?.metadata_json ?? null, {});
    const nullableString = (value: unknown): string | null =>
      typeof value === 'string' && value.length > 0 ? value : null;
    return {
      validationStatus: row?.validation_status ?? 'unverified',
      tokenProgram: row?.token_program ?? null,
      decimals: row?.decimals ?? null,
      validatedAt: row?.validated_at ?? null,
      supplyRaw: nullableString(metadata.supplyRaw),
      mintAuthority: nullableString(metadata.mintAuthority),
      freezeAuthority: nullableString(metadata.freezeAuthority),
      reason: nullableString(metadata.reason),
    };
  }

  async tokenRecordsForProviderRefresh(
    provider: MarketDataProvider,
    limit: number,
    ttlSeconds: number,
  ): Promise<Array<{
    mintAddress: string;
    name: string | null;
    symbol: string | null;
    decimals: number | null;
  }>> {
    const cutoff = new Date(Date.now() - ttlSeconds * 1000).toISOString();
    const rows = await this.db.prepare(`
      SELECT t.mint_address, t.name, t.symbol, t.decimals
      FROM tokens t
      LEFT JOIN (
        SELECT mint_address, MAX(checked_at) AS checked_at
        FROM provider_token_status
        WHERE provider = ?
        GROUP BY mint_address
      ) checked ON checked.mint_address = t.mint_address
      WHERE checked.checked_at IS NULL OR checked.checked_at <= ?
      ORDER BY
        CASE WHEN checked.checked_at IS NULL THEN 0 ELSE 1 END ASC,
        checked.checked_at ASC,
        t.last_seen_at DESC,
        t.mint_address ASC
      LIMIT ?
    `).bind(provider, cutoff, limit).all<{
      mint_address: string;
      name: string | null;
      symbol: string | null;
      decimals: number | null;
    }>();
    return (rows.results ?? []).map((row) => ({
      mintAddress: row.mint_address,
      name: row.name,
      symbol: row.symbol,
      decimals: row.decimals,
    }));
  }

  async tokensForHeliusValidation(limit: number, ttlSeconds: number): Promise<string[]> {
    const cutoff = new Date(Date.now() - ttlSeconds * 1000).toISOString();
    const rows = await this.db.prepare(`
      SELECT mint_address FROM tokens
      WHERE validation_status = 'unverified'
         OR validated_at IS NULL
         OR validated_at <= ?
      ORDER BY last_seen_at DESC
      LIMIT ?
    `).bind(cutoff, limit).all<{ mint_address: string }>();
    return (rows.results ?? []).map((row) => row.mint_address);
  }

  async upsertCandidate(candidate: DiscoveryCandidate, timestamp: string): Promise<void> {
    await this.db.prepare(`
      INSERT INTO tokens (
        mint_address, chain_id, name, symbol, first_seen_at, last_seen_at,
        metadata_json, validation_status, created_at, updated_at
      ) VALUES (?, 'solana', ?, ?, ?, ?, ?, 'unverified', ?, ?)
      ON CONFLICT(mint_address) DO UPDATE SET
        name = COALESCE(excluded.name, tokens.name),
        symbol = COALESCE(excluded.symbol, tokens.symbol),
        last_seen_at = excluded.last_seen_at,
        metadata_json = COALESCE(excluded.metadata_json, tokens.metadata_json),
        updated_at = excluded.updated_at
    `).bind(
      candidate.mintAddress,
      candidate.name,
      candidate.symbol,
      timestamp,
      timestamp,
      JSON.stringify(candidate.metadata),
      timestamp,
      timestamp,
    ).run();

    await this.db.prepare(`
      INSERT INTO token_sources (
        mint_address, provider, discovery_type, is_promoted,
        first_detected_at, last_detected_at, metadata_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(mint_address, provider, discovery_type) DO UPDATE SET
        is_promoted = MAX(token_sources.is_promoted, excluded.is_promoted),
        last_detected_at = excluded.last_detected_at,
        metadata_json = excluded.metadata_json
    `).bind(
      candidate.mintAddress,
      candidate.provider,
      candidate.discoveryType,
      candidate.isPromoted ? 1 : 0,
      timestamp,
      timestamp,
      JSON.stringify(candidate.metadata),
    ).run();
  }

  async upsertPool(pool: NormalizedPool, timestamp: string): Promise<void> {
    await this.db.prepare(`
      INSERT INTO pools (
        pool_address, chain_id, dex_id, name, base_mint, quote_mint,
        created_at_source, first_seen_at, last_seen_at, status, metadata_json, created_at, updated_at
      ) VALUES (?, 'solana', ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?)
      ON CONFLICT(pool_address) DO UPDATE SET
        dex_id = COALESCE(excluded.dex_id, pools.dex_id),
        name = COALESCE(excluded.name, pools.name),
        base_mint = excluded.base_mint,
        quote_mint = excluded.quote_mint,
        created_at_source = COALESCE(excluded.created_at_source, pools.created_at_source),
        last_seen_at = excluded.last_seen_at,
        status = 'active',
        metadata_json = excluded.metadata_json,
        updated_at = excluded.updated_at
    `).bind(
      pool.address,
      pool.dexId,
      pool.name,
      pool.baseMint,
      pool.quoteMint,
      pool.createdAt,
      timestamp,
      timestamp,
      JSON.stringify(pool.metadata),
      timestamp,
      timestamp,
    ).run();
  }

  async linkTokenPool(mintAddress: string, poolAddress: string, timestamp: string): Promise<void> {
    await this.db.prepare(`
      INSERT INTO token_pools (mint_address, pool_address, is_primary, primary_reason, linked_at)
      VALUES (?, ?, 0, NULL, ?)
      ON CONFLICT(mint_address, pool_address) DO NOTHING
    `).bind(mintAddress, poolAddress, timestamp).run();
  }

  async setPrimaryPool(
    mintAddress: string,
    poolAddress: string,
    reason: string,
  ): Promise<void> {
    await this.db.batch([
      this.db.prepare('UPDATE token_pools SET is_primary = 0, primary_reason = NULL WHERE mint_address = ?')
        .bind(mintAddress),
      this.db.prepare(`
        UPDATE token_pools SET is_primary = 1, primary_reason = ?
        WHERE mint_address = ? AND pool_address = ?
      `).bind(reason, mintAddress, poolAddress),
    ]);
  }

  async insertObservation(observation: NormalizedObservation): Promise<number | null> {
    const result = await this.db.prepare(`
      INSERT INTO market_observations (
        mint_address, pool_address, provider, price_usd, liquidity_usd, market_cap_usd,
        fdv_usd, volume_json, transactions_json, price_changes_json, block_id,
        source_timestamp, fetched_at, quality_status, quality_flags_json, raw_payload_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      RETURNING id
    `).bind(
      observation.mintAddress,
      observation.poolAddress,
      observation.provider,
      observation.priceUsdRaw ?? (observation.priceUsd === null ? null : String(observation.priceUsd)),
      observation.liquidityUsd === null ? null : String(observation.liquidityUsd),
      observation.marketCapUsd === null ? null : String(observation.marketCapUsd),
      observation.fdvUsd === null ? null : String(observation.fdvUsd),
      JSON.stringify(observation.volume),
      JSON.stringify(observation.transactions),
      JSON.stringify(observation.priceChanges),
      observation.blockId,
      observation.sourceTimestamp,
      observation.fetchedAt,
      observation.qualityStatus,
      JSON.stringify(observation.qualityFlags),
      JSON.stringify(observation.rawPayload),
    ).first<{ id: number }>();
    return result?.id ?? null;
  }

  async insertDiscrepancy(input: {
    mintAddress: string;
    providerA: string;
    providerB: string;
    priceA: number;
    priceB: number;
    differencePercent: number;
    observationAId: number | null;
    observationBId: number | null;
    observedAt: string;
    thresholdPercent: number;
  }): Promise<void> {
    await this.db.prepare(`
      INSERT INTO price_discrepancies (
        mint_address, provider_a, provider_b, price_a, price_b, difference_percent,
        observation_a_id, observation_b_id, observed_at, threshold_percent
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(mint_address, provider_a, provider_b, observation_a_id, observation_b_id) DO NOTHING
    `).bind(
      input.mintAddress,
      input.providerA,
      input.providerB,
      String(input.priceA),
      String(input.priceB),
      input.differencePercent,
      input.observationAId,
      input.observationBId,
      input.observedAt,
      input.thresholdPercent,
    ).run();
  }

  async updateObservationQuality(id: number, status: string, flags: string[]): Promise<void> {
    await this.db.prepare(`
      UPDATE market_observations SET quality_status = ?, quality_flags_json = ? WHERE id = ?
    `).bind(status, JSON.stringify(flags), id).run();
  }

  async insertSnapshot(input: {
    id: string;
    ingestionRunId: string;
    mintAddress: string;
    poolAddress: string | null;
    capturedAt: string;
    market: unknown;
    provenance: unknown;
    sourceObservations: unknown[];
    onChainValidation: unknown;
    qualityStatus: string;
    qualityFlags: string[];
  }): Promise<void> {
    await this.db.prepare(`
      INSERT INTO market_snapshots (
        id, ingestion_run_id, mint_address, pool_address, captured_at, snapshot_schema_version,
        market_json, provenance_json, source_observations_json, onchain_validation_json,
        quality_status, quality_flags_json
      ) VALUES (?, ?, ?, ?, ?, '1.0', ?, ?, ?, ?, ?, ?)
      ON CONFLICT(ingestion_run_id, mint_address) DO NOTHING
    `).bind(
      input.id,
      input.ingestionRunId,
      input.mintAddress,
      input.poolAddress,
      input.capturedAt,
      JSON.stringify(input.market),
      JSON.stringify(input.provenance),
      JSON.stringify(input.sourceObservations),
      JSON.stringify(input.onChainValidation),
      input.qualityStatus,
      JSON.stringify(input.qualityFlags),
    ).run();
  }

  async insertCandles(candles: NormalizedCandle[]): Promise<number> {
    if (candles.length === 0) return 0;
    let inserted = 0;
    for (let offset = 0; offset < candles.length; offset += 25) {
      const chunk = candles.slice(offset, offset + 25);
      const results = await this.db.batch(chunk.map((candle) => this.db.prepare(`
      INSERT INTO ohlcv_candles (
        pool_address, mint_address, provider, timeframe, timestamp, open, high, low, close,
        volume, fetched_at, quality_status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(pool_address, mint_address, provider, timeframe, timestamp) DO NOTHING
    `).bind(
      candle.poolAddress,
      candle.mintAddress,
      candle.provider,
      candle.timeframe,
      candle.timestamp,
      String(candle.open),
      String(candle.high),
      String(candle.low),
      String(candle.close),
      String(candle.volume),
      candle.fetchedAt,
      candle.qualityStatus,
      )));
      inserted += results.reduce((sum, result) => sum + (result.meta?.changes ?? 0), 0);
    }
    return inserted;
  }

  async recordTokenProviderStatus(
    mintAddress: string,
    provider: MarketDataProvider,
    status: 'available' | 'omitted' | 'error' | 'unavailable',
    reason: string | null,
    checkedAt: string,
  ): Promise<void> {
    await this.db.prepare(`
      INSERT INTO provider_token_status (mint_address, provider, status, reason, checked_at)
      VALUES (?, ?, ?, ?, ?)
    `).bind(mintAddress, provider, status, reason, checkedAt).run();
  }

  async updateTokenValidation(input: {
    mintAddress: string;
    tokenProgram: string | null;
    decimals: number | null;
    status: 'valid' | 'invalid' | 'unavailable';
    validatedAt: string;
    metadata: unknown;
  }): Promise<void> {
    await this.db.prepare(`
      UPDATE tokens SET token_program = ?, decimals = COALESCE(?, decimals),
        validation_status = ?, validated_at = ?, metadata_json = ?, updated_at = ?
      WHERE mint_address = ?
    `).bind(
      input.tokenProgram,
      input.decimals,
      input.status,
      input.validatedAt,
      JSON.stringify(input.metadata),
      input.validatedAt,
      input.mintAddress,
    ).run();
  }

  async startRun(id: string, jobType: string, startedAt: string): Promise<void> {
    await this.db.prepare(`
      INSERT INTO ingestion_runs (id, job_type, started_at, status)
      VALUES (?, ?, ?, 'running')
      ON CONFLICT(id) DO UPDATE SET
        job_type = excluded.job_type,
        started_at = excluded.started_at,
        completed_at = NULL,
        status = 'running',
        providers_used = '[]',
        tokens_discovered = 0,
        pools_discovered = 0,
        observations_saved = 0,
        candles_saved = 0,
        errors_count = 0,
        summary_json = NULL
    `).bind(id, jobType, startedAt).run();
  }

  async finishRun(input: {
    id: string;
    completedAt: string;
    status: 'completed' | 'partial' | 'failed' | 'skipped';
    metrics: {
      tokensDiscovered: number;
      poolsDiscovered: number;
      observationsSaved: number;
      candlesSaved: number;
      errorsCount: number;
      providersUsed: string[];
      errors?: Array<{ provider: string; code: string; message: string }>;
    };
  }): Promise<void> {
    await this.db.prepare(`
      UPDATE ingestion_runs SET completed_at = ?, status = ?, providers_used = ?,
        tokens_discovered = ?, pools_discovered = ?, observations_saved = ?,
        candles_saved = ?, errors_count = ?, summary_json = ?
      WHERE id = ?
    `).bind(
      input.completedAt,
      input.status,
      JSON.stringify(input.metrics.providersUsed),
      input.metrics.tokensDiscovered,
      input.metrics.poolsDiscovered,
      input.metrics.observationsSaved,
      input.metrics.candlesSaved,
      input.metrics.errorsCount,
      JSON.stringify({ errors: input.metrics.errors ?? [] }),
      input.id,
    ).run();
  }

  async acquireLock(lockKey: string, ownerId: string, leaseSeconds: number): Promise<boolean> {
    const now = new Date();
    const nowIso = now.toISOString();
    const expires = new Date(now.getTime() + leaseSeconds * 1000).toISOString();
    const result = await this.db.prepare(`
      INSERT INTO ingestion_locks (lock_key, owner_id, locked_at, lease_expires_at, updated_at)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(lock_key) DO UPDATE SET
        owner_id = excluded.owner_id,
        locked_at = excluded.locked_at,
        lease_expires_at = excluded.lease_expires_at,
        updated_at = excluded.updated_at
      WHERE ingestion_locks.lease_expires_at <= excluded.locked_at
      RETURNING owner_id
    `).bind(lockKey, ownerId, nowIso, expires, nowIso).first<{ owner_id: string }>();
    return result?.owner_id === ownerId;
  }

  async releaseLock(lockKey: string, ownerId: string): Promise<void> {
    await this.db.prepare('DELETE FROM ingestion_locks WHERE lock_key = ? AND owner_id = ?')
      .bind(lockKey, ownerId).run();
  }

  async cleanup(retention: {
    cacheDays: number;
    usageDays: number;
    runDays: number;
    eventDays: number;
  }): Promise<{ cache: number; usage: number; runs: number; tokenStatuses: number; locks: number; apiBuckets: number; events: number }> {
    const now = Date.now();
    const cacheCutoff = new Date(now - retention.cacheDays * 86_400_000).toISOString();
    const usageCutoff = new Date(now - retention.usageDays * 86_400_000).toISOString();
    const runCutoff = new Date(now - retention.runDays * 86_400_000).toISOString();
    const eventCutoff = new Date(now - retention.eventDays * 86_400_000).toISOString();
    const nowIso = new Date(now).toISOString();
    const results = await this.db.batch([
      this.db.prepare('DELETE FROM provider_cache WHERE expires_at < ?').bind(cacheCutoff),
      this.db.prepare('DELETE FROM provider_usage WHERE time_bucket < ?').bind(usageCutoff),
      this.db.prepare('DELETE FROM provider_token_status WHERE checked_at < ?').bind(usageCutoff),
      this.db.prepare('DELETE FROM ingestion_runs WHERE started_at < ? AND status <> \'running\'').bind(runCutoff),
      this.db.prepare('DELETE FROM ingestion_locks WHERE lease_expires_at < ?').bind(nowIso),
      this.db.prepare('DELETE FROM api_rate_limits WHERE time_bucket < ?').bind(usageCutoff),
      this.db.prepare('DELETE FROM system_events WHERE created_at < ?').bind(eventCutoff),
    ]);
    return {
      cache: results[0]?.meta?.changes ?? 0,
      usage: results[1]?.meta?.changes ?? 0,
      tokenStatuses: results[2]?.meta?.changes ?? 0,
      runs: results[3]?.meta?.changes ?? 0,
      locks: results[4]?.meta?.changes ?? 0,
      apiBuckets: results[5]?.meta?.changes ?? 0,
      events: results[6]?.meta?.changes ?? 0,
    };
  }

  async listTokens(query: {
    limit: number;
    offset: number;
    sort: 'last_seen' | 'liquidity' | 'volume';
    order: 'asc' | 'desc';
    status?: string;
    search?: string;
  }): Promise<{ items: TokenListItem[]; total: number }> {
    const where: string[] = [];
    const values: unknown[] = [];
    if (query.status) {
      where.push('t.validation_status = ?');
      values.push(query.status);
    }
    if (query.search) {
      where.push('(LOWER(COALESCE(t.name, \'\')) LIKE ? OR LOWER(COALESCE(t.symbol, \'\')) LIKE ? OR LOWER(t.mint_address) LIKE ?)');
      const pattern = `%${query.search.toLowerCase()}%`;
      values.push(pattern, pattern, pattern);
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const sortSql = query.sort === 'liquidity'
      ? 'CAST(COALESCE(latest.liquidity_usd, \'0\') AS REAL)'
      : query.sort === 'volume'
        ? 'CAST(COALESCE(json_extract(latest.volume_json, \'$.h24\'), 0) AS REAL)'
        : 't.last_seen_at';
    const direction = query.order === 'asc' ? 'ASC' : 'DESC';

    const count = await this.db.prepare(`SELECT COUNT(*) AS count FROM tokens t ${whereSql}`)
      .bind(...values).first<{ count: number }>();
    const rows = await this.db.prepare(`
      SELECT
        t.mint_address, t.name, t.symbol, t.decimals, t.validation_status,
        t.first_seen_at, t.last_seen_at,
        tp.pool_address AS primary_pool_address,
        p.dex_id,
        latest.price_usd, latest.liquidity_usd, latest.volume_json,
        latest.quality_status, latest.quality_flags_json, latest.fetched_at
      FROM tokens t
      LEFT JOIN token_pools tp ON tp.mint_address = t.mint_address AND tp.is_primary = 1
      LEFT JOIN pools p ON p.pool_address = tp.pool_address
      LEFT JOIN market_observations latest ON latest.id = (
        SELECT o.id FROM market_observations o
        WHERE o.mint_address = t.mint_address
          AND o.pool_address = tp.pool_address
          AND o.provider IN ('dexscreener', 'geckoterminal')
          AND datetime(o.fetched_at) >= datetime('now', '-15 minutes')
        ORDER BY
          CASE
            WHEN o.quality_status IN ('invalid', 'unavailable', 'stale') THEN 1
            ELSE 0
          END ASC,
          CASE
            WHEN o.price_usd IS NOT NULL
              AND o.liquidity_usd IS NOT NULL
              AND json_extract(o.volume_json, '$.h24') IS NOT NULL THEN 0
            ELSE 1
          END ASC,
          o.fetched_at DESC,
          o.id DESC
        LIMIT 1
      )
      ${whereSql}
      ORDER BY ${sortSql} ${direction}, t.mint_address ASC
      LIMIT ? OFFSET ?
    `).bind(...values, query.limit, query.offset).all<{
      mint_address: string;
      name: string | null;
      symbol: string | null;
      decimals: number | null;
      validation_status: TokenListItem['validationStatus'];
      first_seen_at: string;
      last_seen_at: string;
      primary_pool_address: string | null;
      dex_id: string | null;
      price_usd: string | null;
      liquidity_usd: string | null;
      volume_json: string | null;
      quality_status: TokenListItem['qualityStatus'];
      quality_flags_json: string | null;
      fetched_at: string | null;
    }>();

    const items = (rows.results ?? []).map((row): TokenListItem => {
      const volume = safeJson<Record<string, unknown>>(row.volume_json, {});
      return {
        mintAddress: row.mint_address,
        name: row.name,
        symbol: row.symbol,
        decimals: row.decimals,
        validationStatus: row.validation_status,
        firstSeenAt: row.first_seen_at,
        lastSeenAt: row.last_seen_at,
        primaryPoolAddress: row.primary_pool_address,
        dexId: row.dex_id,
        priceUsd: toNullableNumber(row.price_usd),
        liquidityUsd: toNullableNumber(row.liquidity_usd),
        volumeH24: finiteNumber(volume.h24),
        qualityStatus: row.quality_status,
        qualityFlags: safeJson<string[]>(row.quality_flags_json, []),
        lastObservationAt: row.fetched_at,
      };
    });

    return { items, total: count?.count ?? 0 };
  }

  async tokenDetail(mintAddress: string): Promise<TokenDetail | null> {
    const token = await this.db.prepare('SELECT * FROM tokens WHERE mint_address = ?')
      .bind(mintAddress).first<{
        mint_address: string;
        chain_id: 'solana';
        name: string | null;
        symbol: string | null;
        decimals: number | null;
        token_program: string | null;
        validation_status: TokenDetail['token']['validationStatus'];
        validated_at: string | null;
        first_seen_at: string;
        last_seen_at: string;
      }>();
    if (!token) return null;

    const [poolRows, sourceRows, observationRows] = await Promise.all([
      this.db.prepare(`
        SELECT tp.pool_address, tp.is_primary, tp.primary_reason, p.dex_id,
          p.base_mint, p.quote_mint, p.created_at_source, p.last_seen_at
        FROM token_pools tp JOIN pools p ON p.pool_address = tp.pool_address
        WHERE tp.mint_address = ?
        ORDER BY tp.is_primary DESC, p.last_seen_at DESC
        LIMIT 50
      `).bind(mintAddress).all<{
        pool_address: string; is_primary: number; primary_reason: string | null;
        dex_id: string | null; base_mint: string; quote_mint: string;
        created_at_source: string | null; last_seen_at: string;
      }>(),
      this.db.prepare(`
        SELECT provider, discovery_type, is_promoted, first_detected_at, last_detected_at
        FROM token_sources WHERE mint_address = ?
        ORDER BY last_detected_at DESC LIMIT 50
      `).bind(mintAddress).all<{
        provider: MarketDataProvider; discovery_type: string; is_promoted: number;
        first_detected_at: string; last_detected_at: string;
      }>(),
      this.db.prepare(`
        SELECT id, provider, pool_address, price_usd, liquidity_usd, market_cap_usd,
          fdv_usd, block_id, source_timestamp, fetched_at, quality_status, quality_flags_json
        FROM market_observations
        WHERE mint_address = ?
        ORDER BY fetched_at DESC, id DESC
        LIMIT 20
      `).bind(mintAddress).all<{
        id: number; provider: MarketDataProvider; pool_address: string | null;
        price_usd: string | null; liquidity_usd: string | null; market_cap_usd: string | null;
        fdv_usd: string | null; block_id: number | null; source_timestamp: string | null;
        fetched_at: string; quality_status: TokenDetail['latestObservations'][number]['qualityStatus'];
        quality_flags_json: string;
      }>(),
    ]);

    return {
      token: {
        mintAddress: token.mint_address,
        chainId: token.chain_id,
        name: token.name,
        symbol: token.symbol,
        decimals: token.decimals,
        tokenProgram: token.token_program,
        validationStatus: token.validation_status,
        validatedAt: token.validated_at,
        firstSeenAt: token.first_seen_at,
        lastSeenAt: token.last_seen_at,
      },
      pools: (poolRows.results ?? []).map((row) => ({
        poolAddress: row.pool_address,
        dexId: row.dex_id,
        baseMint: row.base_mint,
        quoteMint: row.quote_mint,
        isPrimary: row.is_primary === 1,
        primaryReason: row.primary_reason,
        createdAtSource: row.created_at_source,
        lastSeenAt: row.last_seen_at,
      })),
      sources: (sourceRows.results ?? []).map((row) => ({
        provider: row.provider,
        discoveryType: row.discovery_type,
        isPromoted: row.is_promoted === 1,
        firstDetectedAt: row.first_detected_at,
        lastDetectedAt: row.last_detected_at,
      })),
      latestObservations: (observationRows.results ?? []).map((row) => ({
        id: row.id,
        provider: row.provider,
        poolAddress: row.pool_address,
        priceUsd: toNullableNumber(row.price_usd),
        liquidityUsd: toNullableNumber(row.liquidity_usd),
        marketCapUsd: toNullableNumber(row.market_cap_usd),
        fdvUsd: toNullableNumber(row.fdv_usd),
        blockId: row.block_id,
        sourceTimestamp: row.source_timestamp,
        fetchedAt: row.fetched_at,
        qualityStatus: row.quality_status,
        qualityFlags: safeJson<string[]>(row.quality_flags_json, []),
      })),
    };
  }

  async observations(mintAddress: string, limit: number, offset: number, provider?: string): Promise<{
    items: Array<Record<string, unknown>>;
    total: number;
  }> {
    const filter = provider ? 'AND provider = ?' : '';
    const params = provider ? [mintAddress, provider] : [mintAddress];
    const count = await this.db.prepare(`
      SELECT COUNT(*) AS count FROM market_observations WHERE mint_address = ? ${filter}
    `).bind(...params).first<{ count: number }>();
    const rows = await this.db.prepare(`
      SELECT id, mint_address, pool_address, provider, price_usd, liquidity_usd,
        market_cap_usd, fdv_usd, volume_json, transactions_json, price_changes_json,
        block_id, source_timestamp, fetched_at, quality_status, quality_flags_json
      FROM market_observations WHERE mint_address = ? ${filter}
      ORDER BY fetched_at DESC, id DESC LIMIT ? OFFSET ?
    `).bind(...params, limit, offset).all<Record<string, unknown>>();
    return {
      items: (rows.results ?? []).map((row) => ({
        id: row.id,
        mintAddress: row.mint_address,
        poolAddress: row.pool_address,
        provider: row.provider,
        priceUsd: toNullableNumber(row.price_usd),
        liquidityUsd: toNullableNumber(row.liquidity_usd),
        marketCapUsd: toNullableNumber(row.market_cap_usd),
        fdvUsd: toNullableNumber(row.fdv_usd),
        volume: safeJson(row.volume_json as string, {}),
        transactions: safeJson(row.transactions_json as string, {}),
        priceChanges: safeJson(row.price_changes_json as string, {}),
        blockId: row.block_id,
        sourceTimestamp: row.source_timestamp,
        fetchedAt: row.fetched_at,
        qualityStatus: row.quality_status,
        qualityFlags: safeJson(row.quality_flags_json as string, []),
      })),
      total: count?.count ?? 0,
    };
  }

  async candles(poolAddress: string, mintAddress: string, timeframe: string, limit: number, before?: number): Promise<OhlcvCandle[]> {
    const beforeSql = before ? 'AND timestamp < ?' : '';
    const params: unknown[] = [poolAddress, mintAddress, timeframe];
    if (before) params.push(before);
    params.push(limit);
    const rows = await this.db.prepare(`
      SELECT pool_address, mint_address, provider, timeframe, timestamp, open, high, low, close,
        volume, fetched_at, quality_status
      FROM ohlcv_candles WHERE pool_address = ? AND mint_address = ? AND timeframe = ? ${beforeSql}
      ORDER BY timestamp DESC LIMIT ?
    `).bind(...params).all<{
      pool_address: string; mint_address: string; provider: MarketDataProvider; timeframe: OhlcvCandle['timeframe'];
      timestamp: number; open: string; high: string; low: string; close: string;
      volume: string; fetched_at: string; quality_status: OhlcvCandle['qualityStatus'];
    }>();
    return (rows.results ?? []).map((row) => ({
      poolAddress: row.pool_address,
      mintAddress: row.mint_address,
      provider: row.provider,
      timeframe: row.timeframe,
      timestamp: row.timestamp,
      open: Number(row.open),
      high: Number(row.high),
      low: Number(row.low),
      close: Number(row.close),
      volume: Number(row.volume),
      fetchedAt: row.fetched_at,
      qualityStatus: row.quality_status,
    }));
  }

  async ingestionRuns(limit: number, offset: number): Promise<{ items: IngestionRunSummary[]; total: number }> {
    const count = await this.db.prepare('SELECT COUNT(*) AS count FROM ingestion_runs')
      .first<{ count: number }>();
    const rows = await this.db.prepare(`
      SELECT * FROM ingestion_runs ORDER BY started_at DESC LIMIT ? OFFSET ?
    `).bind(limit, offset).all<{
      id: string; job_type: string; started_at: string; completed_at: string | null; status: IngestionRunSummary['status'];
      providers_used: string; tokens_discovered: number; pools_discovered: number; observations_saved: number;
      candles_saved: number; errors_count: number; summary_json: string | null;
    }>();
    return {
      total: count?.count ?? 0,
      items: (rows.results ?? []).map((row) => ({
        id: row.id,
        jobType: row.job_type,
        startedAt: row.started_at,
        completedAt: row.completed_at,
        status: row.status,
        providersUsed: safeJson<string[]>(row.providers_used, []),
        tokensDiscovered: row.tokens_discovered,
        poolsDiscovered: row.pools_discovered,
        observationsSaved: row.observations_saved,
        candlesSaved: row.candles_saved,
        errorsCount: row.errors_count,
        summary: safeJson<Record<string, unknown> | null>(row.summary_json, null),
      })),
    };
  }

  async updateTokenDecimals(mintAddress: string, decimals: number | null): Promise<void> {
    if (decimals === null) return;
    await this.db.prepare(`
      UPDATE tokens SET decimals = COALESCE(decimals, ?), updated_at = ? WHERE mint_address = ?
    `).bind(decimals, new Date().toISOString(), mintAddress).run();
  }

  async marketDataSummary(): Promise<{
    lastRunAt: string | null;
    lastRunStatus: string | null;
    tokensCount: number;
    poolsCount: number;
    observationsCount: number;
  }> {
    const [run, tokens, pools, observations] = await Promise.all([
      this.db.prepare('SELECT completed_at, status FROM ingestion_runs ORDER BY started_at DESC LIMIT 1')
        .first<{ completed_at: string | null; status: string }>(),
      this.db.prepare('SELECT COUNT(*) AS count FROM tokens').first<{ count: number }>(),
      this.db.prepare('SELECT COUNT(*) AS count FROM pools').first<{ count: number }>(),
      this.db.prepare('SELECT COUNT(*) AS count FROM market_observations').first<{ count: number }>(),
    ]);
    return {
      lastRunAt: run?.completed_at ?? null,
      lastRunStatus: run?.status ?? null,
      tokensCount: tokens?.count ?? 0,
      poolsCount: pools?.count ?? 0,
      observationsCount: observations?.count ?? 0,
    };
  }

  async incrementApiRateLimit(clientHash: string, routeKey: string, limit: number): Promise<boolean> {
    const now = Date.now();
    const bucket = new Date(Math.floor(now / 60_000) * 60_000).toISOString();
    const nowIso = new Date(now).toISOString();
    const row = await this.db.prepare(`
      INSERT INTO api_rate_limits (client_hash, route_key, time_bucket, request_count, updated_at)
      VALUES (?, ?, ?, 1, ?)
      ON CONFLICT(client_hash, route_key, time_bucket) DO UPDATE SET
        request_count = api_rate_limits.request_count + 1,
        updated_at = excluded.updated_at
      WHERE api_rate_limits.request_count < ?
      RETURNING request_count
    `).bind(clientHash, routeKey, bucket, nowIso, limit)
      .first<{ request_count: number }>();
    return row !== null;
  }
}
