import type { WorkerEnv } from '../../../../env.js';
import { getMarketDataConfig } from '../../config.js';
import { requestProviderJson } from '../../http-client.js';
import type { MarketDataRepository } from '../../repository.js';
import type { NormalizedCandle } from '../../types.js';
import { geckoOhlcvToCandles, geckoResourcesToData, geckoTimeframeParameters } from '../../normalizers/geckoterminal.js';

const BASE_URL = 'https://api.geckoterminal.com/api/v2';
const API_VERSION = '20230203';

export class GeckoTerminalClient {
  private readonly config;
  constructor(private readonly env: WorkerEnv['Bindings'], private readonly repository: MarketDataRepository) {
    this.config = getMarketDataConfig(env).providers.geckoterminal;
  }

  get enabled(): boolean {
    return this.config.enabled;
  }

  private async getResource(path: string, cacheKey: string) {
    return requestProviderJson<unknown>(this.repository, {
      provider: 'geckoterminal',
      endpoint: path.split('?')[0] ?? 'unknown',
      url: `${BASE_URL}${path}`,
      cacheKey,
      cacheTtlSeconds: this.config.cacheTtlSeconds,
      budget: this.config.budget,
      globalBudget: this.config.budget,
      timeoutMs: getMarketDataConfig(this.env).requestTimeoutMs,
      headers: { Accept: `application/json;version=${API_VERSION}` },
    });
  }

  private async discoverPages(discoveryType: 'new_pool' | 'trending_pool', duration?: '5m' | '1h' | '6h' | '24h') {
    const candidates = new Map<string, ReturnType<typeof geckoResourcesToData>['candidates'][number]>();
    const pools = new Map<string, ReturnType<typeof geckoResourcesToData>['pools'][number]>();
    const observations: ReturnType<typeof geckoResourcesToData>['observations'] = [];
    let fetchedAt = new Date().toISOString();
    let stale = false;

    for (let page = 1; page <= this.config.discoveryPages; page += 1) {
      const endpoint = discoveryType === 'new_pool' ? 'new_pools' : 'trending_pools';
      const params = new URLSearchParams({
        page: String(page),
        include: 'base_token,quote_token,dex',
      });
      if (duration) params.set('duration', duration);
      const cacheKey = `geckoterminal:${endpoint}:solana:${duration ?? 'all'}:page-${page}`;
      const response = await this.getResource(
        `/networks/solana/${endpoint}?${params.toString()}`,
        cacheKey,
      );
      const normalized = geckoResourcesToData(response.data, response.fetchedAt, discoveryType);
      fetchedAt = response.fetchedAt;
      stale = stale || response.stale;
      for (const candidate of normalized.candidates) {
        const key = `${candidate.mintAddress}:${candidate.discoveryType}`;
        if (!candidates.has(key)) candidates.set(key, candidate);
      }
      for (const pool of normalized.pools) {
        const current = pools.get(pool.address);
        if (!current || (pool.liquidityUsd ?? -1) > (current.liquidityUsd ?? -1)) pools.set(pool.address, pool);
      }
      observations.push(...normalized.observations);
    }

    return {
      candidates: [...candidates.values()],
      pools: [...pools.values()],
      observations,
      fetchedAt,
      stale,
    };
  }

  async discoverNewPools() {
    if (!this.config.enabled) return null;
    return this.discoverPages('new_pool');
  }

  async discoverTrendingPools(duration: '5m' | '1h' | '6h' | '24h' = '24h') {
    if (!this.config.enabled) return null;
    return this.discoverPages('trending_pool', duration);
  }

  async getPool(poolAddress: string) {
    if (!this.config.enabled) return null;
    if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(poolAddress)) return null;
    const response = await this.getResource(
      `/networks/solana/pools/${encodeURIComponent(poolAddress)}?include=base_token,quote_token,dex`,
      `geckoterminal:pool:solana:${poolAddress}`,
    );
    return { data: response.data, fetchedAt: response.fetchedAt, stale: response.stale };
  }

  async getOhlcv(input: {
    poolAddress: string;
    mintAddress: string;
    timeframe: string;
    limit: number;
    before?: number;
    tokenSide: 'base' | 'quote';
  }): Promise<{ candles: NormalizedCandle[]; stale: boolean } | null> {
    if (!this.config.enabled) return null;
    const params = geckoTimeframeParameters(input.timeframe);
    if (!params || !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(input.poolAddress) ||
      !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(input.mintAddress)) return null;
    const query = new URLSearchParams({
      aggregate: String(params.aggregate),
      limit: String(Math.max(1, Math.min(500, input.limit))),
      currency: 'usd',
      token: input.tokenSide,
      include_empty_intervals: 'false',
    });
    if (input.before) query.set('before_timestamp', String(input.before));
    const key = `geckoterminal:ohlcv:solana:${input.poolAddress}:${input.mintAddress}:${input.timeframe}:${input.before ?? 'latest'}`;
    const response = await this.getResource(
      `/networks/solana/pools/${encodeURIComponent(input.poolAddress)}/ohlcv/${params.timeframe}?${query.toString()}`,
      key,
    );
    return {
      candles: geckoOhlcvToCandles(
        response.data,
        input.poolAddress,
        input.mintAddress,
        input.timeframe,
        response.fetchedAt,
        input.tokenSide,
      ),
      stale: response.stale,
    };
  }
}
