import type { NormalizedObservation } from '../types.js';
import type { JupiterPriceRow } from '../providers/jupiter/schemas.js';
import { positiveNumber, nonNegativeNumber } from './numbers.js';

export const jupiterPriceToObservation = (
  mintAddress: string,
  price: JupiterPriceRow,
  fetchedAt: string,
): NormalizedObservation => {
  const priceUsd = positiveNumber(price.usdPrice);
  const liquidity = nonNegativeNumber(price.liquidity);
  const flags: string[] = [];
  if (priceUsd === null) flags.push('PRICE_MISSING_OR_INVALID');
  if (liquidity === null) flags.push('LIQUIDITY_NOT_REPORTED');
  if (price.decimals === undefined) flags.push('DECIMALS_NOT_REPORTED');

  return {
    mintAddress,
    poolAddress: null, // Jupiter V3 aggregates across pools; it does not identify a single pool.
    provider: 'jupiter',
    priceUsd,
    priceUsdRaw: Number.isFinite(price.usdPrice) ? String(price.usdPrice) : null,
    liquidityUsd: liquidity,
    marketCapUsd: null,
    fdvUsd: null,
    volume: { m5: null, h1: null, h6: null, h24: null },
    transactions: {
      buysM5: null, sellsM5: null, buysH1: null, sellsH1: null, buysH24: null, sellsH24: null,
    },
    priceChanges: { m5: null, h1: null, h6: null, h24: price.priceChange24h ?? null },
    blockId: price.blockId ?? null,
    sourceTimestamp: null, // createdAt is token creation metadata, not the price update timestamp.
    fetchedAt,
    qualityStatus: priceUsd === null ? 'invalid' : (flags.length ? 'partial' : 'valid'),
    qualityFlags: flags,
    rawPayload: {
      ...price,
      liquidityScope: 'aggregated_across_pools',
      createdAtSemantics: 'token_creation_metadata_not_price_timestamp',
    },
  };
};

export const jupiterOmittedToObservation = (
  mintAddress: string,
  fetchedAt: string,
): NormalizedObservation => ({
  mintAddress,
  poolAddress: null,
  provider: 'jupiter',
  priceUsd: null,
  priceUsdRaw: null,
  liquidityUsd: null,
  marketCapUsd: null,
  fdvUsd: null,
  volume: { m5: null, h1: null, h6: null, h24: null },
  transactions: {
    buysM5: null, sellsM5: null, buysH1: null, sellsH1: null, buysH24: null, sellsH24: null,
  },
  priceChanges: { m5: null, h1: null, h6: null, h24: null },
  blockId: null,
  sourceTimestamp: null,
  fetchedAt,
  qualityStatus: 'unavailable',
  qualityFlags: ['PRICE_OMITTED_BY_PROVIDER'],
  rawPayload: {
    omitted: true,
    reason: 'Jupiter does not return a key when no reliable price is available.',
  },
});
