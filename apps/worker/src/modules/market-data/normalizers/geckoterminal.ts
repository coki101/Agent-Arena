import type { MarketDataProvider } from '@agent-arena/shared';
import { isValidSolanaAddress, nonNegativeInteger, nonNegativeNumber, positiveNumber, finiteNumber } from './numbers.js';
import type { DiscoveryCandidate, NormalizedCandle, NormalizedObservation, NormalizedPool } from '../types.js';

type UnknownRecord = Record<string, unknown>;

const record = (value: unknown): UnknownRecord =>
  value !== null && typeof value === 'object' && !Array.isArray(value) ? value as UnknownRecord : {};

const stringValue = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() !== '' ? value.trim() : null;

const relatedId = (pool: UnknownRecord, relation: string): string | null => {
  const relationships = record(pool.relationships);
  const entry = record(relationships[relation]);
  const data = record(entry.data);
  return stringValue(data.id);
};

const includedTokenMap = (included: unknown): Map<string, { address: string; name: string | null; symbol: string | null; decimals: number | null }> => {
  const result = new Map<string, { address: string; name: string | null; symbol: string | null; decimals: number | null }>();
  if (!Array.isArray(included)) return result;
  for (const item of included) {
    const resource = record(item);
    if (resource.type !== 'token') continue;
    const attributes = record(resource.attributes);
    const id = stringValue(resource.id);
    const address = stringValue(attributes.address);
    if (!id || !address || !isValidSolanaAddress(address)) continue;
    result.set(id, {
      address,
      name: stringValue(attributes.name),
      symbol: stringValue(attributes.symbol),
      decimals: nonNegativeInteger(attributes.decimals),
    });
  }
  return result;
};

const tokenByRelation = (
  pool: UnknownRecord,
  relation: 'base_token' | 'quote_token',
  tokens: Map<string, { address: string; name: string | null; symbol: string | null; decimals: number | null }>,
) => {
  const id = relatedId(pool, relation);
  if (!id) return null;
  const included = tokens.get(id);
  if (included) return included;
  const address = id.startsWith('solana_') ? id.slice('solana_'.length) : null;
  return address && isValidSolanaAddress(address)
    ? { address, name: null, symbol: null, decimals: null }
    : null;
};

const poolResourceSchema = (pool: UnknownRecord, tokens: ReturnType<typeof includedTokenMap>, fetchedAt: string) => {
  const attributes = record(pool.attributes);
  const base = tokenByRelation(pool, 'base_token', tokens);
  const quote = tokenByRelation(pool, 'quote_token', tokens);
  const address = stringValue(attributes.address);
  if (!base || !quote || !address || !isValidSolanaAddress(address)) return null;

  const priceChange = record(attributes.price_change_percentage);
  const volume = record(attributes.volume_usd);
  const transactions = record(attributes.transactions);
  const dexId = relatedId(pool, 'dex');
  const getTxn = (interval: string, side: 'buys' | 'sells') =>
    nonNegativeInteger(record(transactions[interval])[side]);

  const created = stringValue(attributes.pool_created_at);
  const createdAt = created && Number.isFinite(Date.parse(created)) ? new Date(created).toISOString() : null;
  const poolNormalized: NormalizedPool = {
    address,
    dexId,
    name: stringValue(attributes.name),
    baseMint: base.address,
    quoteMint: quote.address,
    baseName: base.name,
    baseSymbol: base.symbol,
    quoteName: quote.name,
    quoteSymbol: quote.symbol,
    createdAt,
    liquidityUsd: nonNegativeNumber(attributes.reserve_in_usd),
    marketCapUsd: nonNegativeNumber(attributes.market_cap_usd),
    fdvUsd: nonNegativeNumber(attributes.fdv_usd),
    metadata: { provider: 'geckoterminal', fetchedAt, resourceId: stringValue(pool.id) },
  };

  const makeObservation = (
    mint: string,
    price: unknown,
    tokenSide: 'base' | 'quote',
  ): NormalizedObservation | null => {
    const parsedPrice = positiveNumber(price);
    const liquidity = nonNegativeNumber(attributes.reserve_in_usd);
    const flags: string[] = [];
    if (parsedPrice === null) flags.push('PRICE_MISSING_OR_INVALID');
    if (liquidity === null) flags.push('LIQUIDITY_MISSING_OR_INVALID');
    return {
      mintAddress: mint,
      poolAddress: address,
      provider: 'geckoterminal' as MarketDataProvider,
      priceUsd: parsedPrice,
      priceUsdRaw: typeof price === 'string' ? price : (typeof price === 'number' ? String(price) : null),
      liquidityUsd: liquidity,
      marketCapUsd: nonNegativeNumber(attributes.market_cap_usd),
      fdvUsd: nonNegativeNumber(attributes.fdv_usd),
      volume: {
        m5: nonNegativeNumber(volume.m5),
        h1: nonNegativeNumber(volume.h1),
        h6: nonNegativeNumber(volume.h6),
        h24: nonNegativeNumber(volume.h24),
      },
      transactions: {
        buysM5: getTxn('m5', 'buys'),
        sellsM5: getTxn('m5', 'sells'),
        buysH1: getTxn('h1', 'buys'),
        sellsH1: getTxn('h1', 'sells'),
        buysH24: getTxn('h24', 'buys'),
        sellsH24: getTxn('h24', 'sells'),
      },
      priceChanges: {
        m5: finiteNumber(priceChange.m5),
        h1: finiteNumber(priceChange.h1),
        h6: finiteNumber(priceChange.h6),
        h24: finiteNumber(priceChange.h24),
      },
      blockId: null,
      sourceTimestamp: null,
      fetchedAt,
      qualityStatus: flags.length ? 'partial' : 'valid',
      qualityFlags: [...flags, `TOKEN_PRICE_SIDE_${tokenSide.toUpperCase()}`],
      rawPayload: pool,
    };
  };

  const observations: NormalizedObservation[] = [];
  const baseObservation = makeObservation(base.address, attributes.base_token_price_usd, 'base');
  const quoteObservation = makeObservation(quote.address, attributes.quote_token_price_usd, 'quote');
  if (baseObservation) observations.push(baseObservation);
  if (quoteObservation) observations.push(quoteObservation);

  return { pool: poolNormalized, base, quote, observations };
};

export const geckoResourcesToData = (
  payload: unknown,
  fetchedAt: string,
  discoveryType: string,
): {
  candidates: DiscoveryCandidate[];
  pools: NormalizedPool[];
  observations: NormalizedObservation[];
} => {
  const root = record(payload);
  const data = Array.isArray(root.data) ? root.data : [];
  const tokens = includedTokenMap(root.included);
  const candidates = new Map<string, DiscoveryCandidate>();
  const pools: NormalizedPool[] = [];
  const observations: NormalizedObservation[] = [];
  const commonQuoteMints = new Set([
    'So11111111111111111111111111111111111111112',
    'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
    'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB',
  ]);

  for (const resource of data) {
    const normalized = poolResourceSchema(record(resource), tokens, fetchedAt);
    if (!normalized) continue;
    pools.push(normalized.pool);
    observations.push(...normalized.observations);

    for (const token of [normalized.base, normalized.quote]) {
      if (commonQuoteMints.has(token.address)) continue;
      if (!candidates.has(token.address)) {
        candidates.set(token.address, {
          mintAddress: token.address,
          name: token.name,
          symbol: token.symbol,
          provider: 'geckoterminal',
          discoveryType,
          isPromoted: false,
          metadata: {
            poolAddress: normalized.pool.address,
            dexId: normalized.pool.dexId,
            sourceSignal: discoveryType,
            promotionalSignal: false,
            decimals: token.decimals,
          },
        });
      }
    }
  }

  return { candidates: [...candidates.values()], pools, observations };
};

const timeframeMap: Record<string, { timeframe: 'minute' | 'hour' | 'day'; aggregate: number }> = {
  minute_1: { timeframe: 'minute', aggregate: 1 },
  minute_5: { timeframe: 'minute', aggregate: 5 },
  minute_15: { timeframe: 'minute', aggregate: 15 },
  hour_1: { timeframe: 'hour', aggregate: 1 },
  hour_4: { timeframe: 'hour', aggregate: 4 },
  day_1: { timeframe: 'day', aggregate: 1 },
};

export const geckoOhlcvToCandles = (
  payload: unknown,
  poolAddress: string,
  mintAddress: string,
  timeframeKey: string,
  fetchedAt: string,
  tokenSide: 'base' | 'quote',
  nowMs = Date.now(),
): NormalizedCandle[] => {
  const root = record(payload);
  const data = record(root.data);
  const attributes = record(data.attributes);
  const rows = Array.isArray(attributes.ohlcv_list) ? attributes.ohlcv_list : [];
  const timeframe = timeframeMap[timeframeKey];
  if (!timeframe || !isValidSolanaAddress(poolAddress) || !isValidSolanaAddress(mintAddress)) return [];

  const result: NormalizedCandle[] = [];
  const seen = new Set<number>();
  for (const row of rows) {
    if (!Array.isArray(row) || row.length < 6) continue;
    const timestamp = nonNegativeInteger(row[0]);
    const open = positiveNumber(row[1]);
    const high = positiveNumber(row[2]);
    const low = positiveNumber(row[3]);
    const close = positiveNumber(row[4]);
    const volume = nonNegativeNumber(row[5]);
    if (
      timestamp === null ||
      timestamp > Math.floor(nowMs / 1000) + 60 ||
      open === null || high === null || low === null || close === null || volume === null ||
      high < Math.max(open, close) || low > Math.min(open, close) ||
      high < low || seen.has(timestamp)
    ) continue;
    seen.add(timestamp);
    result.push({
      poolAddress,
      mintAddress,
      provider: 'geckoterminal',
      timeframe: timeframeKey as NormalizedCandle['timeframe'],
      timestamp,
      open,
      high,
      low,
      close,
      volume,
      fetchedAt,
      qualityStatus: 'valid',
    });
  }
  return result.sort((a, b) => a.timestamp - b.timestamp);
};

export const geckoTimeframeParameters = (timeframe: string): { timeframe: string; aggregate: number } | null => {
  const value = timeframeMap[timeframe];
  return value ?? null;
};
