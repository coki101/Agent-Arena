import { describe, expect, it, vi } from 'vitest';
import { dexBoostSchema, dexPairSchema, dexTokenProfileSchema } from '../src/modules/market-data/providers/dexscreener/schemas.js';
import { dexBoostToCandidate, dexPairToObservation, dexPairToPool, dexProfileToCandidate } from '../src/modules/market-data/normalizers/dexscreener.js';
import { geckoOhlcvToCandles, geckoResourcesToData } from '../src/modules/market-data/normalizers/geckoterminal.js';
import { jupiterPriceResponseSchema } from '../src/modules/market-data/providers/jupiter/schemas.js';
import { jupiterOmittedToObservation, jupiterPriceToObservation } from '../src/modules/market-data/normalizers/jupiter.js';
import { HeliusRpcClient } from '../src/modules/market-data/providers/helius/client.js';
import { getMarketDataConfig } from '../src/modules/market-data/config.js';
import { comparePrices, selectPrimaryPools, isTimestampFresh } from '../src/modules/market-data/quality.js';
import { normalizedMarketSnapshotSchema } from '@agent-arena/shared';
import { MarketDataRepository } from '../src/modules/market-data/repository.js';
import { requestProviderJson } from '../src/modules/market-data/http-client.js';
import { runMarketDataIngestion } from '../src/modules/market-data/ingestion.js';
import type { DiscoveryCandidate, NormalizedObservation, NormalizedPool } from '../src/modules/market-data/types.js';

const MINT = 'DezXAZ8z7PnrnRJjz3wXBoRgixCaZz8wY6rKjZn3HCzX';
const QUOTE = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const POOL = '58oQChx4yWmvKdwLLZzBi4ChoCc2fqCUWBkwMihLYQo2';
const FETCHED_AT = '2026-12-31T00:00:00.000Z';

const dexPairFixture = {
  chainId: 'solana',
  dexId: 'raydium',
  url: 'https://dexscreener.com/solana/example',
  pairAddress: POOL,
  baseToken: { address: MINT, name: 'Bonk', symbol: 'BONK' },
  quoteToken: { address: QUOTE, name: 'USD Coin', symbol: 'USDC' },
  priceUsd: '0.001',
  volume: { m5: 120, h1: 1200, h6: 6000, h24: 24000 },
  txns: {
    m5: { buys: 4, sells: 2 },
    h1: { buys: 40, sells: 20 },
    h24: { buys: 400, sells: 200 },
  },
  priceChange: { m5: 1.2, h1: 3.4, h6: -2.1, h24: 12.5 },
  liquidity: { usd: 12500 },
  fdv: 1000000,
  marketCap: 900000,
  pairCreatedAt: 1767000000000,
};

const geckoFixture = {
  data: [{
    id: 'solana_' + POOL,
    type: 'pool',
    attributes: {
      address: POOL,
      name: 'BONK / USDC',
      reserve_in_usd: '15000',
      base_token_price_usd: '0.0011',
      quote_token_price_usd: '1',
      market_cap_usd: '950000',
      fdv_usd: '1050000',
      pool_created_at: '2026-12-30T00:00:00Z',
      price_change_percentage: { m5: '1.0', h1: '2.0', h6: '-1.0', h24: '15.0' },
      volume_usd: { m5: '100', h1: '1000', h6: '6000', h24: '30000' },
      transactions: {
        m5: { buys: 5, sells: 3 },
        h1: { buys: 50, sells: 30 },
        h24: { buys: 500, sells: 300 },
      },
    },
    relationships: {
      base_token: { data: { id: 'solana_' + MINT, type: 'token' } },
      quote_token: { data: { id: 'solana_' + QUOTE, type: 'token' } },
      dex: { data: { id: 'raydium' } },
    },
  }],
  included: [
    { id: 'solana_' + MINT, type: 'token', attributes: { address: MINT, name: 'Bonk', symbol: 'BONK', decimals: 5 } },
    { id: 'solana_' + QUOTE, type: 'token', attributes: { address: QUOTE, name: 'USD Coin', symbol: 'USDC', decimals: 6 } },
  ],
};

describe('DEX Screener adapter and normalization', () => {
  it('accepts Solana token profiles and rejects non-Solana or malformed mints', () => {
    const profile = dexTokenProfileSchema.parse({
      chainId: 'solana',
      tokenAddress: MINT,
      url: 'https://dexscreener.com/solana/example',
    });
    expect(dexProfileToCandidate(profile, FETCHED_AT)?.mintAddress).toBe(MINT);
    expect(dexProfileToCandidate({ ...profile, chainId: 'ethereum' }, FETCHED_AT)).toBeNull();
    expect(dexProfileToCandidate({ ...profile, tokenAddress: 'not-a-mint' }, FETCHED_AT)).toBeNull();
  });

  it('marks boosts as promotional discovery, not organic demand', () => {
    const boost = dexBoostSchema.parse({ chainId: 'solana', tokenAddress: MINT, amount: 100, totalAmount: 300 });
    const candidate = dexBoostToCandidate(boost, FETCHED_AT);
    expect(candidate?.isPromoted).toBe(true);
    expect(candidate?.metadata.promotionalSignal).toBe(true);
    expect(candidate?.discoveryType).toBe('token_boost_latest');
  });

  it('assigns priceUsd to the base mint only and preserves raw decimals', () => {
    const pair = dexPairSchema.parse(dexPairFixture);
    const pool = dexPairToPool(pair);
    const observation = dexPairToObservation(pair, FETCHED_AT);
    expect(pool?.address).toBe(POOL);
    expect(pool?.baseMint).toBe(MINT);
    expect(observation?.mintAddress).toBe(MINT);
    expect(observation?.priceUsd).toBe(0.001);
    expect(observation?.priceUsdRaw).toBe('0.001');
    expect(observation?.marketCapUsd).toBe(900000);
    expect(observation?.transactions.buysM5).toBe(4);
  });

  it('keeps negative or zero prices invalid and missing liquidity partial', () => {
    const base = dexPairSchema.parse(dexPairFixture);
    const negative = dexPairToObservation({ ...base, priceUsd: '-1' }, FETCHED_AT);
    const zero = dexPairToObservation({ ...base, priceUsd: '0' }, FETCHED_AT);
    const missingLiquidity = dexPairToObservation({ ...base, liquidity: null }, FETCHED_AT);
    expect(negative?.qualityStatus).toBe('invalid');
    expect(zero?.qualityStatus).toBe('invalid');
    expect(missingLiquidity?.qualityStatus).toBe('partial');
    expect(missingLiquidity?.liquidityUsd).toBeNull();
  });
});

describe('GeckoTerminal adapter and OHLCV normalization', () => {
  it('extracts Solana pools, included tokens, and base/quote market observations', () => {
    const result = geckoResourcesToData(geckoFixture, FETCHED_AT, 'new_pool');
    expect(result.pools).toHaveLength(1);
    expect(result.pools[0]?.address).toBe(POOL);
    expect(result.candidates.map((candidate) => candidate.mintAddress)).toContain(MINT);
    expect(result.candidates.map((candidate) => candidate.mintAddress)).not.toContain(QUOTE);
    expect(result.observations.find((item) => item.mintAddress === MINT)?.priceUsd).toBe(0.0011);
    expect(result.observations.find((item) => item.mintAddress === QUOTE)?.priceUsd).toBe(1);
    expect(result.observations[0]?.provider).toBe('geckoterminal');
  });

  it('stores only observed OHLCV rows, skips duplicate, invalid and future candles', () => {
    const payload = {
      data: {
        attributes: {
          ohlcv_list: [
            [1767000000, 1, 1.2, 0.9, 1.1, 100],
            [1767000000, 1, 1.2, 0.9, 1.1, 100],
            [1767000300, 1.1, 1.3, 1.0, 1.2, 120],
            [1767000600, 1, 0.8, 0.9, 1.1, 100],
            [1767999999, 1, 1.2, 0.9, 1.1, 100],
          ],
        },
      },
    };
    const candles = geckoOhlcvToCandles(
      payload,
      POOL,
      MINT,
      'minute_5',
      FETCHED_AT,
      'base',
      1767001000000,
    );
    expect(candles).toHaveLength(2);
    expect(candles.every((candle) => candle.provider === 'geckoterminal')).toBe(true);
    expect(candles.every((candle) => candle.mintAddress === MINT)).toBe(true);
  });
});

describe('Jupiter Price V3 adapter and normalization', () => {
  it('validates provider response and keeps percentage, block and decimals semantics', () => {
    const response = jupiterPriceResponseSchema.parse({
      [MINT]: {
        usdPrice: 0.0012,
        blockId: 300000000,
        decimals: 5,
        priceChange24h: -7.5,
        liquidity: 20000,
        createdAt: '2026-12-01T00:00:00Z',
      },
    });
    const observation = jupiterPriceToObservation(MINT, response[MINT]!, FETCHED_AT);
    expect(observation.priceUsd).toBe(0.0012);
    expect(observation.priceChanges.h24).toBe(-7.5);
    expect(observation.blockId).toBe(300000000);
    expect(observation.sourceTimestamp).toBeNull();
    expect(observation.poolAddress).toBeNull();
    expect(response.MissingMint).toBeUndefined();
  });

  it('records an omitted Jupiter mint as unavailable with a null price', () => {
    const observation = jupiterOmittedToObservation(MINT, FETCHED_AT);
    expect(observation.priceUsd).toBeNull();
    expect(observation.qualityStatus).toBe('unavailable');
    expect(observation.qualityFlags).toContain('PRICE_OMITTED_BY_PROVIDER');
    expect(observation.poolAddress).toBeNull();
  });

  it('does not turn a zero price into a valid zero-price observation', () => {
    const observation = jupiterPriceToObservation(MINT, {
      usdPrice: 0,
      blockId: null,
      decimals: 5,
      priceChange24h: null,
      liquidity: null,
    }, FETCHED_AT);
    expect(observation.priceUsd).toBeNull();
    expect(observation.qualityStatus).toBe('invalid');
    expect(observation.qualityFlags).toContain('PRICE_MISSING_OR_INVALID');
  });
});

describe('Helius optional on-chain validation', () => {
  it('does not make a network request or fail when the optional key is absent', async () => {
    const repository = {} as MarketDataRepository;
    const client = new HeliusRpcClient({
      DB: {} as D1Database,
      APP_ENV: 'test',
      APP_VERSION: '0.1.0',
      ALLOWED_ORIGINS: '',
    }, repository);
    const result = await client.validateMint(MINT);
    expect(client.enabled).toBe(false);
    expect(result.status).toBe('unavailable');
    expect(result.reason).toBe('HELIUS_API_KEY_NOT_CONFIGURED');
  });

  it('keeps Helius disabled in runtime configuration when the key is absent', () => {
    const config = getMarketDataConfig({
      DB: {} as D1Database,
      APP_ENV: 'test',
      APP_VERSION: '0.1.0',
      ALLOWED_ORIGINS: '',
    });
    expect(config.providers.helius.enabled).toBe(false);
    expect(config.providers.helius.apiKey).toBeNull();
  });
});

describe('Market data quality rules', () => {
  it('flags price conflicts above the configured 5 percent threshold', () => {
    expect(comparePrices(1, 1.04, 5)?.conflicted).toBe(false);
    expect(comparePrices(1, 1.1, 5)?.conflicted).toBe(true);
    expect(comparePrices(0, 1, 5)).toBeNull();
    expect(comparePrices(Number.NaN, 1, 5)).toBeNull();
  });

  it('selects the highest-liquidity valid pool with a deterministic tie break', () => {
    const pools = [
      { address: POOL, dexId: 'raydium', name: null, baseMint: MINT, quoteMint: QUOTE, baseName: null, baseSymbol: null, quoteName: null, quoteSymbol: null, createdAt: null, liquidityUsd: 200, marketCapUsd: null, fdvUsd: null, metadata: {} },
      { address: '7YttLkHDoNj9wyDur5t5Nb7T9KX4uS1g9F5T9b9', dexId: 'orca', name: null, baseMint: MINT, quoteMint: QUOTE, baseName: null, baseSymbol: null, quoteName: null, quoteSymbol: null, createdAt: null, liquidityUsd: 200, marketCapUsd: null, fdvUsd: null, metadata: {} },
      { address: 'SysvarRent111111111111111111111111111111111', dexId: 'other', name: null, baseMint: MINT, quoteMint: QUOTE, baseName: null, baseSymbol: null, quoteName: null, quoteSymbol: null, createdAt: null, liquidityUsd: 100000, marketCapUsd: null, fdvUsd: null, metadata: {} },
    ];
    const observations = [
      { mintAddress: MINT, poolAddress: POOL, priceUsd: 1, qualityStatus: 'valid' as const },
      { mintAddress: MINT, poolAddress: '7YttLkHDoNj9wyDur5t5Nb7T9KX4uS1g9F5T9b9', priceUsd: 1, qualityStatus: 'valid' as const },
      { mintAddress: MINT, poolAddress: 'SysvarRent111111111111111111111111111111111', priceUsd: 3, qualityStatus: 'stale' as const },
    ];
    const selected = selectPrimaryPools([MINT], pools, 100, observations);
    expect(selected.get(MINT)?.poolAddress).toBe(pools.slice(0, 2).map((pool) => pool.address).sort()[0]);
    expect(selected.get(MINT)?.reason).toContain('highest_valid_price_and_liquidity_usd');
    expect(selectPrimaryPools([MINT], pools, 100, []).has(MINT)).toBe(false);
    expect(selectPrimaryPools([MINT], pools, 100, [
      { mintAddress: MINT, poolAddress: 'SysvarRent111111111111111111111111111111111', priceUsd: 3, qualityStatus: 'stale' },
    ]).has(MINT)).toBe(false);
  });

  it('checks data freshness without treating missing timestamps as fresh', () => {
    expect(isTimestampFresh(FETCHED_AT, Date.parse(FETCHED_AT) + 60000, 120)).toBe(true);
    expect(isTimestampFresh(null)).toBe(false);
    expect(isTimestampFresh('not-a-date')).toBe(false);
    expect(isTimestampFresh(new Date(Date.now() + 600000).toISOString())).toBe(false);
  });

  it('validates a normalized snapshot without inventing a pool or missing metrics', () => {
    const snapshot = {
      chainId: 'solana',
      token: { mintAddress: MINT, name: null, symbol: 'BONK', decimals: null, tokenProgram: null },
      pool: null,
      market: {
        priceUsd: null, priceUsdRaw: null, liquidityUsd: null, marketCapUsd: null, fdvUsd: null,
        volume: { m5: null, h1: null, h6: null, h24: null },
        transactions: { buysM5: null, sellsM5: null, buysH1: null, sellsH1: null, buysH24: null, sellsH24: null },
        priceChanges: { m5: null, h1: null, h6: null, h24: null },
      },
      provenance: { provider: 'dexscreener', providerPoolId: null, sourceTimestamp: null, fetchedAt: FETCHED_AT, blockId: null },
      quality: { status: 'partial', flags: ['PRICE_UNAVAILABLE'], dataAgeSeconds: null },
    };
    expect(normalizedMarketSnapshotSchema.parse(snapshot).pool).toBeNull();
    expect(() => normalizedMarketSnapshotSchema.parse({
      ...snapshot,
      market: { ...snapshot.market, priceUsd: Number.NaN },
    })).toThrow();
  });
});

describe('Provider HTTP resilience', () => {
  it('persists Retry-After cooldown for HTTP 429', async () => {
    const setProviderHealth = vi.fn(async (input: {
      provider: string;
      enabled: boolean;
      status: string;
      statusCode?: number | null;
      errorCode?: string | null;
      cooldownUntil?: string | null;
      success?: boolean;
    }) => {
      void input;
    });
    const repository = {
      getCache: vi.fn(async () => null),
      getProviderHealth: vi.fn(async () => null),
      consumeBudget: vi.fn(async () => true),
      incrementUsageError: vi.fn(async () => undefined),
      setProviderHealth,
      setCache: vi.fn(async () => undefined),
    } as unknown as MarketDataRepository;
    const fetcher = vi.fn(async () => new Response('{}', {
      status: 429,
      headers: { 'Retry-After': '45' },
    }));

    await expect(requestProviderJson(repository, {
      provider: 'geckoterminal',
      endpoint: 'new-pools',
      url: 'https://api.geckoterminal.com/api/v2/networks/solana/new_pools',
      budget: { bucketSeconds: 60, maxRequests: 8 },
      globalBudget: { bucketSeconds: 60, maxRequests: 8 },
      timeoutMs: 1000,
    }, fetcher as typeof fetch)).rejects.toMatchObject({ code: 'HTTP_429', statusCode: 429 });

    expect(setProviderHealth).toHaveBeenCalledWith(expect.objectContaining({
      status: 'rate_limited',
      statusCode: 429,
      errorCode: 'HTTP_429',
    }));
    const cooldown = setProviderHealth.mock.calls[0]?.[0].cooldownUntil;
    expect(typeof cooldown).toBe('string');
    expect(Date.parse(cooldown!) > Date.now() + 30000).toBe(true);
  });

  it('does not retry Jupiter on a 5xx inside its rate-limit reservation window', async () => {
    const consumeBudget = vi.fn(async () => true);
    const repository = {
      getCache: vi.fn(async () => null),
      getProviderHealth: vi.fn(async () => null),
      consumeBudget,
      incrementUsageError: vi.fn(async () => undefined),
      setProviderHealth: vi.fn(async () => undefined),
      setCache: vi.fn(async () => undefined),
    } as unknown as MarketDataRepository;
    const fetcher = vi.fn(async () => new Response('temporary failure', { status: 503 }));

    await expect(requestProviderJson(repository, {
      provider: 'jupiter',
      endpoint: 'price-v3',
      url: 'https://api.jup.ag/price/v3?ids=example',
      budget: { bucketSeconds: 2, maxRequests: 1 },
      globalBudget: { bucketSeconds: 2, maxRequests: 1 },
      timeoutMs: 1000,
      maxAttempts: 1,
    }, fetcher as typeof fetch)).rejects.toMatchObject({ code: 'HTTP_503', statusCode: 503 });

    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(consumeBudget).toHaveBeenCalledTimes(2);
  });

  it('returns stale cached data rather than failing during provider outages', async () => {
    const repository = {
      getCache: vi.fn(async () => ({
        payload: { cached: true },
        fetchedAt: '2026-12-30T00:00:00.000Z',
        expiresAt: '2026-12-30T00:01:00.000Z',
        statusCode: 200,
        fresh: false,
      })),
      getProviderHealth: vi.fn(async () => null),
      consumeBudget: vi.fn(async () => true),
      incrementUsageError: vi.fn(async () => undefined),
      setProviderHealth: vi.fn(async () => undefined),
      setCache: vi.fn(async () => undefined),
    } as unknown as MarketDataRepository;
    const fetcher = vi.fn(async () => { throw new TypeError('network unavailable'); });
    const result = await requestProviderJson<{ cached: boolean }>(repository, {
      provider: 'jupiter',
      endpoint: 'price-v3',
      url: 'https://api.jup.ag/price/v3?ids=example',
      cacheKey: 'jupiter:test',
      budget: { bucketSeconds: 2, maxRequests: 1 },
      timeoutMs: 1000,
    }, fetcher as typeof fetch);
    expect(result.data.cached).toBe(true);
    expect(result.stale).toBe(true);
    expect(result.cacheHit).toBe(true);
  });
});

describe('Full market-data ingestion vertical slice', () => {
  it('discovers, normalizes, cross-checks, validates and persists one token without network calls', async () => {
    const candidate: DiscoveryCandidate = {
      mintAddress: MINT,
      name: 'Bonk',
      symbol: 'BONK',
      provider: 'dexscreener',
      discoveryType: 'token_profile_latest',
      isPromoted: false,
      metadata: { promotionalSignal: false },
    };
    const pool: NormalizedPool = {
      address: POOL,
      dexId: 'raydium',
      name: 'BONK / USDC',
      baseMint: MINT,
      quoteMint: QUOTE,
      baseName: 'Bonk',
      baseSymbol: 'BONK',
      quoteName: 'USD Coin',
      quoteSymbol: 'USDC',
      createdAt: null,
      liquidityUsd: 12500,
      marketCapUsd: 900000,
      fdvUsd: 1000000,
      metadata: {},
    };
    const dexObservation: NormalizedObservation = {
      mintAddress: MINT,
      poolAddress: POOL,
      provider: 'dexscreener',
      priceUsd: 0.001,
      priceUsdRaw: '0.001',
      liquidityUsd: 12500,
      marketCapUsd: 900000,
      fdvUsd: 1000000,
      volume: { m5: 120, h1: 1200, h6: 6000, h24: 24000 },
      transactions: { buysM5: 4, sellsM5: 2, buysH1: 40, sellsH1: 20, buysH24: 400, sellsH24: 200 },
      priceChanges: { m5: 1.2, h1: 3.4, h6: -2.1, h24: 12.5 },
      blockId: null,
      sourceTimestamp: null,
      fetchedAt: FETCHED_AT,
      qualityStatus: 'valid',
      qualityFlags: [],
      rawPayload: { fixture: true },
    };
    const jupiterObservation: NormalizedObservation = {
      ...dexObservation,
      poolAddress: null,
      provider: 'jupiter',
      priceUsd: 0.0012,
      priceUsdRaw: '0.0012',
      blockId: 300000000,
      fetchedAt: FETCHED_AT,
      rawPayload: { fixture: true, blockId: 300000000 },
    };
    const candle = {
      poolAddress: POOL,
      mintAddress: MINT,
      provider: 'geckoterminal' as const,
      timeframe: 'minute_5' as const,
      timestamp: 1767000000,
      open: 0.001,
      high: 0.0012,
      low: 0.0009,
      close: 0.0011,
      volume: 100,
      fetchedAt: FETCHED_AT,
      qualityStatus: 'valid' as const,
    };
    const repository = {
      acquireLock: vi.fn(async () => true),
      releaseLock: vi.fn(async () => undefined),
      startRun: vi.fn(async () => undefined),
      finishRun: vi.fn(async () => undefined),
      upsertCandidates: vi.fn(async () => undefined),
      upsertPools: vi.fn(async () => undefined),
      linkTokenPools: vi.fn(async () => undefined),
      setPrimaryPool: vi.fn(async () => undefined),
      insertObservations: vi.fn(async (items: NormalizedObservation[]) => new Map(
        items.map((item, index) => [
          `${item.mintAddress}:${item.provider}:${item.poolAddress ?? 'none'}`,
          index + 10,
        ]),
      )),
      updateObservationQuality: vi.fn(async () => undefined),
      insertDiscrepancy: vi.fn(async () => undefined),
      primaryPoolDataForMint: vi.fn(async () => null),
      primaryPools: vi.fn(async () => [{ mintAddress: MINT, poolAddress: POOL, tokenSide: 'base' as const }]),
      tokenOnChainValidation: vi.fn(async () => ({
        validationStatus: 'valid' as const,
        tokenProgram: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',
        decimals: 5,
        validatedAt: FETCHED_AT,
        supplyRaw: '1000000000',
        mintAuthority: null,
        freezeAuthority: null,
        reason: null,
      })),
      insertCandles: vi.fn(async (items: unknown[]) => items.length),
      tokensForHeliusValidation: vi.fn(async () => [MINT]),
      updateTokenValidation: vi.fn(async () => undefined),
      recordTokenProviderStatus: vi.fn(async () => undefined),
      updateTokenDecimals: vi.fn(async () => undefined),
      insertSnapshot: vi.fn(async () => undefined),
    } as unknown as MarketDataRepository;

    const providers = {
      dex: {
        enabled: true,
        getLatestProfiles: vi.fn(async () => ({ candidates: [candidate], fetchedAt: FETCHED_AT, stale: false })),
        getLatestBoosts: vi.fn(async () => ({ candidates: [], fetchedAt: FETCHED_AT, stale: false })),
        getPoolsForMints: vi.fn(async () => ({
          pools: [pool],
          observations: [dexObservation],
          errors: [],
          stale: false,
        })),
      },
      gecko: {
        enabled: true,
        discoverNewPools: vi.fn(async () => ({ candidates: [], pools: [], observations: [], fetchedAt: FETCHED_AT, stale: false })),
        discoverTrendingPools: vi.fn(async () => ({ candidates: [], pools: [], observations: [], fetchedAt: FETCHED_AT, stale: false })),
        getOhlcv: vi.fn(async () => ({ candles: [candle], stale: false })),
      },
      jupiter: {
        enabled: true,
        getPrices: vi.fn(async () => ({
          observations: [jupiterObservation],
          omitted: [],
          fetchedAt: FETCHED_AT,
          stale: false,
        })),
      },
      helius: {
        enabled: true,
        validateMint: vi.fn(async () => ({
          mintAddress: MINT,
          exists: true,
          valid: true,
          tokenProgram: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',
          decimals: 5,
          supplyRaw: '1000000000',
          mintAuthority: null,
          freezeAuthority: null,
          status: 'valid' as const,
          checkedAt: FETCHED_AT,
          reason: null,
        })),
      },
    };

    const result = await runMarketDataIngestion({
      DB: {} as D1Database,
      APP_ENV: 'test',
      APP_VERSION: '0.1.0',
      ALLOWED_ORIGINS: '',
      HELIUS_API_KEY: 'test-only-not-a-real-secret',
    }, {
      stage: 'full',
      runId: 'pipeline-fixture-run',
      dependencies: {
        repository,
        providers,
      },
    });

    expect(result.status).toBe('completed');
    expect(result.metrics.tokensDiscovered).toBe(1);
    expect(result.metrics.poolsDiscovered).toBe(1);
    expect(result.metrics.observationsSaved).toBe(2);
    expect(result.metrics.candlesSaved).toBe(1);
    expect(repository.upsertCandidates).toHaveBeenCalled();
    expect(repository.upsertPools).toHaveBeenCalledWith([pool], expect.any(String));
    expect(repository.insertDiscrepancy).toHaveBeenCalledWith(expect.objectContaining({
      mintAddress: MINT,
      providerA: 'dexscreener',
      providerB: 'jupiter',
      thresholdPercent: 5,
    }));
    expect(repository.updateObservationQuality).toHaveBeenCalledTimes(2);
    expect(repository.insertCandles).toHaveBeenCalledWith([candle]);
    expect(repository.updateTokenValidation).toHaveBeenCalledWith(expect.objectContaining({
      mintAddress: MINT,
      status: 'valid',
      decimals: 5,
    }));
    expect(repository.insertSnapshot).toHaveBeenCalledWith(expect.objectContaining({
      ingestionRunId: 'pipeline-fixture-run',
      mintAddress: MINT,
      qualityStatus: 'conflicted',
      qualityFlags: expect.arrayContaining(['PRICE_CONFLICT']),
      sourceObservations: expect.arrayContaining([
        expect.objectContaining({ provider: 'dexscreener', priceUsd: 0.001 }),
        expect.objectContaining({ provider: 'jupiter', priceUsd: 0.0012 }),
      ]),
      onChainValidation: expect.objectContaining({
        validationStatus: 'valid',
        supplyRaw: '1000000000',
      }),
    }));
    expect(repository.finishRun).toHaveBeenCalledWith(expect.objectContaining({ status: 'completed' }));
    expect(repository.releaseLock).toHaveBeenCalledWith('market-data-ingestion:full', expect.any(String));
  });
});


describe('Discover primary-pool market observation selection', () => {
  it('does not let a newer pool-less Jupiter price replace primary-pool liquidity and volume', async () => {
    const sqlStatements: string[] = [];
    const row = {
      mint_address: MINT,
      name: 'Bonk',
      symbol: 'BONK',
      decimals: 5,
      validation_status: 'unverified' as const,
      first_seen_at: FETCHED_AT,
      last_seen_at: FETCHED_AT,
      primary_pool_address: POOL,
      dex_id: 'raydium',
      price_usd: '0.001',
      liquidity_usd: '12500',
      volume_json: JSON.stringify({ h24: 24000 }),
      quality_status: 'valid' as const,
      quality_flags_json: '[]',
      fetched_at: FETCHED_AT,
    };
    const database = {
      prepare: vi.fn((sql: string) => {
        sqlStatements.push(sql);
        const statement = {
          bind: vi.fn(() => statement),
          first: vi.fn(async () => ({ count: 1 })),
          all: vi.fn(async () => ({ results: [row] })),
        };
        return statement;
      }),
    } as unknown as D1Database;

    const result = await new MarketDataRepository(database).listTokens({
      limit: 25,
      offset: 0,
      sort: 'liquidity',
      order: 'desc',
    });

    const listSql = sqlStatements.find((sql) => sql.includes('LEFT JOIN market_observations latest'));
    expect(listSql).toBeDefined();
    expect(listSql).toContain('o.pool_address = tp.pool_address');
    expect(listSql).toContain("o.provider IN ('dexscreener', 'geckoterminal')");
    expect(listSql).toContain("o.quality_status IN ('invalid', 'unavailable', 'stale')");
    expect(listSql).toContain("datetime(o.fetched_at) >= datetime('now', '-15 minutes')");
    expect(listSql).toContain("json_extract(o.volume_json, '$.h24') IS NOT NULL");
    expect(result.items[0]).toMatchObject({
      mintAddress: MINT,
      primaryPoolAddress: POOL,
      priceUsd: 0.001,
      liquidityUsd: 12500,
      volumeH24: 24000,
      qualityStatus: 'valid',
      lastObservationAt: FETCHED_AT,
    });
  });
});

describe('Helius validation status persistence', () => {
  it('leaves error-status persistence to the ingestion orchestrator', async () => {
    const repository = {
      getCache: vi.fn(async () => null),
      getProviderHealth: vi.fn(async () => null),
      consumeBudget: vi.fn(async () => true),
      incrementUsageError: vi.fn(async () => undefined),
      setProviderHealth: vi.fn(async () => undefined),
      recordTokenProviderStatus: vi.fn(async () => undefined),
    } as unknown as MarketDataRepository;
    const fetchMock = vi.fn(async () => new Response(null, { status: 429 }));
    vi.stubGlobal('fetch', fetchMock);

    try {
      const validation = await new HeliusRpcClient({
        DB: {} as D1Database,
        APP_ENV: 'test',
        APP_VERSION: '0.1.0',
        ALLOWED_ORIGINS: '',
        HELIUS_API_KEY: 'test-only-key',
      }, repository).validateMint(MINT);

      expect(validation.status).toBe('unavailable');
      expect(validation.reason).toBe('HTTP_429');
      expect(repository.recordTokenProviderStatus).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
