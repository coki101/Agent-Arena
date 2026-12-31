import type { NormalizedObservation, NormalizedPool } from './types.js';

export interface PriceConflict {
  differencePercent: number;
  conflicted: boolean;
}

export const comparePrices = (
  priceA: number | null,
  priceB: number | null,
  thresholdPercent: number,
): PriceConflict | null => {
  if (
    priceA === null ||
    priceB === null ||
    !Number.isFinite(priceA) ||
    !Number.isFinite(priceB) ||
    priceA <= 0 ||
    priceB <= 0
  ) return null;

  const midpoint = (priceA + priceB) / 2;
  if (!Number.isFinite(midpoint) || midpoint <= 0) return null;
  const differencePercent = (Math.abs(priceA - priceB) / midpoint) * 100;
  return { differencePercent, conflicted: differencePercent > thresholdPercent };
};

export const selectPrimaryPools = (
  mints: string[],
  pools: NormalizedPool[],
  minimumLiquidityUsd: number,
  observations: Array<Pick<NormalizedObservation, 'mintAddress' | 'poolAddress' | 'priceUsd' | 'qualityStatus'>>,
): Map<string, { poolAddress: string; reason: string }> => {
  const selected = new Map<string, { poolAddress: string; reason: string }>();

  for (const mint of [...new Set(mints)].sort()) {
    const eligible = pools
      .filter((pool) =>
        (pool.baseMint === mint || pool.quoteMint === mint) &&
        pool.liquidityUsd !== null &&
        Number.isFinite(pool.liquidityUsd) &&
        pool.liquidityUsd >= minimumLiquidityUsd &&
        isValidSolanaAddress(pool.address) &&
        observations.some((observation) =>
          observation.mintAddress === mint &&
          observation.poolAddress === pool.address &&
          observation.priceUsd !== null &&
          Number.isFinite(observation.priceUsd) &&
          observation.priceUsd > 0 &&
          observation.qualityStatus !== 'invalid' &&
          observation.qualityStatus !== 'unavailable' &&
          observation.qualityStatus !== 'stale'
        ),
      )
      .sort((a, b) => {
        const liquidityDifference = (b.liquidityUsd ?? -1) - (a.liquidityUsd ?? -1);
        return liquidityDifference !== 0 ? liquidityDifference : a.address.localeCompare(b.address);
      });

    const best = eligible[0];
    if (best) {
      selected.set(mint, {
        poolAddress: best.address,
        reason: `highest_valid_price_and_liquidity_usd>=${minimumLiquidityUsd}`,
      });
    }
  }

  return selected;
};

const isValidSolanaAddress = (value: string): boolean =>
  /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(value);

export const observationQuality = (
  observation: Pick<NormalizedObservation, 'priceUsd' | 'liquidityUsd' | 'qualityFlags'>,
): NormalizedObservation['qualityStatus'] => {
  if (observation.qualityFlags.some((flag) => flag === 'INVALID_MINT' || flag === 'INVALID_POOL')) return 'invalid';
  if (observation.qualityFlags.includes('PRICE_CONFLICT')) return 'conflicted';
  if (observation.priceUsd === null || observation.liquidityUsd === null) return 'partial';
  return 'valid';
};

export const isTimestampFresh = (
  timestamp: string | null,
  now = Date.now(),
  maxAgeSeconds = 120,
): boolean => {
  if (!timestamp) return false;
  const parsed = Date.parse(timestamp);
  if (!Number.isFinite(parsed) || parsed > now + 60_000) return false;
  return (now - parsed) / 1000 <= maxAgeSeconds;
};
