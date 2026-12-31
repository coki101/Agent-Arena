import type { DataQualityStatus } from '@agent-arena/shared';
import { decimalText, finiteNumber, nonNegativeInteger, nonNegativeNumber, positiveNumber, isValidSolanaAddress } from './numbers.js';
import type { DiscoveryCandidate, NormalizedObservation, NormalizedPool } from '../types.js';
import type { DexBoost, DexPair, DexTokenProfile } from '../providers/dexscreener/schemas.js';

const dexTimestamp = (value: number | null | undefined): string | null => {
  if (value === null || value === undefined || !Number.isFinite(value) || value <= 0) return null;
  const milliseconds = value > 10_000_000_000 ? value : value * 1000;
  const date = new Date(milliseconds);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
};

const volumeValue = (pair: DexPair, key: string): number | null =>
  nonNegativeNumber(pair.volume?.[key]);

const txnValue = (pair: DexPair, key: string, side: 'buys' | 'sells'): number | null =>
  nonNegativeInteger(pair.txns?.[key]?.[side]);

const changeValue = (pair: DexPair, key: string): number | null =>
  finiteNumber(pair.priceChange?.[key]);

export const dexProfileToCandidate = (profile: DexTokenProfile, fetchedAt: string): DiscoveryCandidate | null => {
  const mint = profile.tokenAddress;
  if (profile.chainId?.toLowerCase() !== 'solana' || !isValidSolanaAddress(mint)) return null;
  return {
    mintAddress: mint,
    name: null,
    symbol: null,
    provider: 'dexscreener',
    discoveryType: 'token_profile_latest',
    isPromoted: false,
    metadata: {
      url: profile.url ?? null,
      description: profile.description ?? null,
      icon: profile.icon ?? null,
      links: profile.links ?? [],
      promotionalSignal: false,
      fetchedAt,
    },
  };
};

export const dexBoostToCandidate = (boost: DexBoost, fetchedAt: string): DiscoveryCandidate | null => {
  const mint = boost.tokenAddress;
  if (boost.chainId?.toLowerCase() !== 'solana' || !isValidSolanaAddress(mint)) return null;
  return {
    mintAddress: mint,
    name: null,
    symbol: null,
    provider: 'dexscreener',
    discoveryType: 'token_boost_latest',
    isPromoted: true,
    metadata: {
      url: boost.url ?? null,
      description: boost.description ?? null,
      amount: boost.amount ?? null,
      totalAmount: boost.totalAmount ?? null,
      promotionalSignal: true,
      fetchedAt,
    },
  };
};

export const dexPairToPool = (pair: DexPair): NormalizedPool | null => {
  const address = pair.pairAddress;
  const baseMint = pair.baseToken.address;
  const quoteMint = pair.quoteToken.address;
  if (pair.chainId?.toLowerCase() !== 'solana') return null;
  if (!isValidSolanaAddress(address) || !isValidSolanaAddress(baseMint) || !isValidSolanaAddress(quoteMint)) return null;

  return {
    address,
    dexId: pair.dexId ?? null,
    name: `${pair.baseToken.symbol ?? pair.baseToken.name ?? 'Unknown'} / ${pair.quoteToken.symbol ?? pair.quoteToken.name ?? 'Unknown'}`,
    baseMint,
    quoteMint,
    baseName: pair.baseToken.name ?? null,
    baseSymbol: pair.baseToken.symbol ?? null,
    quoteName: pair.quoteToken.name ?? null,
    quoteSymbol: pair.quoteToken.symbol ?? null,
    createdAt: dexTimestamp(pair.pairCreatedAt),
    liquidityUsd: nonNegativeNumber(pair.liquidity?.usd),
    marketCapUsd: nonNegativeNumber(pair.marketCap),
    fdvUsd: nonNegativeNumber(pair.fdv),
    metadata: {
      url: pair.url ?? null,
      chainId: pair.chainId,
      priceNative: null,
      boostsActive: pair.boosts?.active ?? null,
      pairCreatedAtRaw: pair.pairCreatedAt ?? null,
    },
  };
};

export const dexPairToObservation = (pair: DexPair, fetchedAt: string): NormalizedObservation | null => {
  const pool = dexPairToPool(pair);
  if (!pool) return null;
  const priceRaw = decimalText(pair.priceUsd);
  const price = positiveNumber(pair.priceUsd);
  const liquidity = nonNegativeNumber(pair.liquidity?.usd);
  const flags: string[] = [];
  if (price === null) flags.push('PRICE_MISSING_OR_INVALID');
  if (liquidity === null) flags.push('LIQUIDITY_MISSING_OR_INVALID');
  if (!price && pair.priceUsd !== null && pair.priceUsd !== undefined) flags.push('INVALID_PRICE');
  if (!pool.address || !pool.baseMint) flags.push('INVALID_POOL_OR_MINT');

  const sourceTimestamp = null; // DEX Screener does not supply an observation timestamp for pair snapshots.
  const qualityStatus: DataQualityStatus = flags.includes('INVALID_POOL_OR_MINT') || flags.includes('INVALID_PRICE')
    ? 'invalid'
    : flags.length > 0
      ? 'partial'
      : 'valid';

  return {
    mintAddress: pool.baseMint, // priceUsd belongs to baseToken only.
    poolAddress: pool.address,
    provider: 'dexscreener',
    priceUsd: price,
    priceUsdRaw: priceRaw,
    liquidityUsd: liquidity,
    marketCapUsd: nonNegativeNumber(pair.marketCap),
    fdvUsd: nonNegativeNumber(pair.fdv),
    volume: {
      m5: volumeValue(pair, 'm5'),
      h1: volumeValue(pair, 'h1'),
      h6: volumeValue(pair, 'h6'),
      h24: volumeValue(pair, 'h24'),
    },
    transactions: {
      buysM5: txnValue(pair, 'm5', 'buys'),
      sellsM5: txnValue(pair, 'm5', 'sells'),
      buysH1: txnValue(pair, 'h1', 'buys'),
      sellsH1: txnValue(pair, 'h1', 'sells'),
      buysH24: txnValue(pair, 'h24', 'buys'),
      sellsH24: txnValue(pair, 'h24', 'sells'),
    },
    priceChanges: {
      m5: changeValue(pair, 'm5'),
      h1: changeValue(pair, 'h1'),
      h6: changeValue(pair, 'h6'),
      h24: changeValue(pair, 'h24'),
    },
    blockId: null,
    sourceTimestamp,
    fetchedAt,
    qualityStatus,
    qualityFlags: flags,
    rawPayload: pair,
  };
};
