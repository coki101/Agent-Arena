import { z } from 'zod';
import type { WorkerEnv } from '../../../../env.js';
import { getMarketDataConfig } from '../../config.js';
import { requestProviderJson } from '../../http-client.js';
import type { MarketDataRepository } from '../../repository.js';
import { isValidSolanaAddress } from '../../normalizers/numbers.js';
import { dexBoostSchema, dexPairSchema, dexTokenProfileSchema } from './schemas.js';
import type { DiscoveryCandidate, NormalizedPool, NormalizedObservation } from '../../types.js';
import { dexBoostToCandidate, dexPairToObservation, dexPairToPool, dexProfileToCandidate } from '../../normalizers/dexscreener.js';

const profileResponseSchema = z.union([z.array(dexTokenProfileSchema), dexTokenProfileSchema]);
const boostResponseSchema = z.union([z.array(dexBoostSchema), dexBoostSchema]);
const pairResponseSchema = z.array(dexPairSchema);

const asArray = <T>(value: T | T[]): T[] => Array.isArray(value) ? value : [value];

export class DexScreenerClient {
  private readonly config;
  constructor(private readonly env: WorkerEnv['Bindings'], private readonly repository: MarketDataRepository) {
    this.config = getMarketDataConfig(env).providers.dexscreener;
  }

  get enabled(): boolean {
    return this.config.enabled;
  }

  async getLatestProfiles(): Promise<{
    candidates: DiscoveryCandidate[];
    fetchedAt: string;
    stale: boolean;
  }> {
    if (!this.config.enabled) return { candidates: [], fetchedAt: new Date().toISOString(), stale: false };
    const response = await requestProviderJson<unknown>(this.repository, {
      provider: 'dexscreener',
      endpoint: 'token-profiles/latest',
      url: 'https://api.dexscreener.com/token-profiles/latest/v1',
      cacheKey: 'dexscreener:token-profiles:latest:v1',
      cacheTtlSeconds: this.config.cacheTtlSeconds,
      budget: this.config.budget,
      globalBudget: this.config.budget,
      timeoutMs: getMarketDataConfig(this.env).requestTimeoutMs,
    });
    const parsed = profileResponseSchema.safeParse(response.data);
    if (!parsed.success) throw new Error('DEX Screener token profile response did not match the expected schema.');
    return {
      candidates: asArray(parsed.data)
        .map((profile) => dexProfileToCandidate(profile, response.fetchedAt))
        .filter((candidate): candidate is DiscoveryCandidate => candidate !== null),
      fetchedAt: response.fetchedAt,
      stale: response.stale,
    };
  }

  async getLatestBoosts(): Promise<{
    candidates: DiscoveryCandidate[];
    fetchedAt: string;
    stale: boolean;
  }> {
    if (!this.config.enabled) return { candidates: [], fetchedAt: new Date().toISOString(), stale: false };
    const response = await requestProviderJson<unknown>(this.repository, {
      provider: 'dexscreener',
      endpoint: 'token-boosts/latest',
      url: 'https://api.dexscreener.com/token-boosts/latest/v1',
      cacheKey: 'dexscreener:token-boosts:latest:v1',
      cacheTtlSeconds: this.config.cacheTtlSeconds,
      budget: this.config.budget,
      globalBudget: this.config.budget,
      timeoutMs: getMarketDataConfig(this.env).requestTimeoutMs,
    });
    const parsed = boostResponseSchema.safeParse(response.data);
    if (!parsed.success) throw new Error('DEX Screener token boost response did not match the expected schema.');
    return {
      candidates: asArray(parsed.data)
        .map((boost) => dexBoostToCandidate(boost, response.fetchedAt))
        .filter((candidate): candidate is DiscoveryCandidate => candidate !== null),
      fetchedAt: response.fetchedAt,
      stale: response.stale,
    };
  }

  async getPoolsForMints(mints: string[]): Promise<{
    pools: NormalizedPool[];
    observations: NormalizedObservation[];
    errors: string[];
    stale: boolean;
  }> {
    if (!this.config.enabled || mints.length === 0) {
      return { pools: [], observations: [], errors: [], stale: false };
    }
    const uniqueMints = [...new Set(mints.filter(isValidSolanaAddress))];
    const pools: NormalizedPool[] = [];
    const observations: NormalizedObservation[] = [];
    const errors: string[] = [];
    let stale = false;

    for (let offset = 0; offset < uniqueMints.length; offset += 30) {
      const chunk = uniqueMints.slice(offset, offset + 30);
      const cacheKey = `dexscreener:tokens:v1:${chunk.slice().sort().join(',')}`;
      try {
        const response = await requestProviderJson<unknown>(this.repository, {
          provider: 'dexscreener',
          endpoint: 'tokens-by-address',
          url: `https://api.dexscreener.com/tokens/v1/solana/${chunk.join(',')}`,
          cacheKey,
          cacheTtlSeconds: this.config.cacheTtlSeconds,
          budget: { bucketSeconds: 60, maxRequests: 250 },
          timeoutMs: getMarketDataConfig(this.env).requestTimeoutMs,
        });
        stale = stale || response.stale;
        const parsed = pairResponseSchema.safeParse(response.data);
        if (!parsed.success) throw new Error('DEX Screener token-pairs response did not match the expected schema.');
        for (const pair of parsed.data) {
          const pool = dexPairToPool(pair);
          if (!pool) continue;
          pools.push(pool);
          const observation = dexPairToObservation(pair, response.fetchedAt);
          if (observation) observations.push(observation);
        }
      } catch (error) {
        errors.push(error instanceof Error ? error.message : 'DEX Screener request failed.');
      }
    }

    return { pools, observations, errors, stale };
  }
}
