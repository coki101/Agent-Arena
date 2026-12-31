import { z } from 'zod';

const base58Address = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const finiteNonNegative = z.number().finite().nonnegative();

export const mintAddressSchema = z.string().regex(base58Address, 'Expected a base58 Solana address.');
export const providerNameSchema = z.enum(['dexscreener', 'geckoterminal', 'jupiter', 'helius']);
export const dataQualityStatusSchema = z.enum(['valid', 'partial', 'stale', 'conflicted', 'invalid', 'unavailable']);
export const providerOperationalStatusSchema = z.enum([
  'healthy',
  'degraded',
  'disabled',
  'missing_credentials',
  'rate_limited',
  'unavailable',
  'unknown',
]);
export const ohlcvTimeframeSchema = z.enum(['minute_1', 'minute_5', 'minute_15', 'hour_1', 'hour_4', 'day_1']);

export const normalizedMarketSnapshotSchema = z.object({
  chainId: z.literal('solana'),
  token: z.object({
    mintAddress: mintAddressSchema,
    name: z.string().nullable(),
    symbol: z.string().nullable(),
    decimals: z.number().int().min(0).max(255).nullable(),
    tokenProgram: z.string().nullable(),
  }),
  pool: z.object({
    address: mintAddressSchema,
    dexId: z.string().nullable(),
    baseMint: mintAddressSchema,
    quoteMint: mintAddressSchema,
    isPrimary: z.boolean(),
    primaryReason: z.string().nullable(),
    createdAt: z.string().datetime().nullable(),
  }).nullable(),
  market: z.object({
    priceUsd: finiteNonNegative.nullable(),
    priceUsdRaw: z.string().nullable(),
    liquidityUsd: finiteNonNegative.nullable(),
    marketCapUsd: finiteNonNegative.nullable(),
    fdvUsd: finiteNonNegative.nullable(),
    volume: z.object({
      m5: finiteNonNegative.nullable(),
      h1: finiteNonNegative.nullable(),
      h6: finiteNonNegative.nullable(),
      h24: finiteNonNegative.nullable(),
    }),
    transactions: z.object({
      buysM5: z.number().int().nonnegative().nullable(),
      sellsM5: z.number().int().nonnegative().nullable(),
      buysH1: z.number().int().nonnegative().nullable(),
      sellsH1: z.number().int().nonnegative().nullable(),
      buysH24: z.number().int().nonnegative().nullable(),
      sellsH24: z.number().int().nonnegative().nullable(),
    }),
    priceChanges: z.object({
      m5: z.number().finite().nullable(),
      h1: z.number().finite().nullable(),
      h6: z.number().finite().nullable(),
      h24: z.number().finite().nullable(),
    }),
  }),
  provenance: z.object({
    provider: providerNameSchema,
    providerPoolId: z.string().nullable(),
    sourceTimestamp: z.string().datetime().nullable(),
    fetchedAt: z.string().datetime(),
    blockId: z.number().int().nonnegative().nullable(),
  }),
  quality: z.object({
    status: dataQualityStatusSchema,
    flags: z.array(z.string()),
    dataAgeSeconds: finiteNonNegative.nullable(),
  }),
});

export const tokenListQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(25),
  offset: z.coerce.number().int().min(0).max(10_000).default(0),
  sort: z.enum(['last_seen', 'liquidity', 'volume']).default('last_seen'),
  order: z.enum(['asc', 'desc']).default('desc'),
  status: z.enum(['unverified', 'valid', 'invalid', 'unavailable']).optional(),
  search: z.string().trim().min(1).max(64).optional(),
});

export const observationsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(25),
  offset: z.coerce.number().int().min(0).max(10_000).default(0),
  provider: providerNameSchema.optional(),
});

export const ohlcvQuerySchema = z.object({
  timeframe: ohlcvTimeframeSchema.default('minute_5'),
  limit: z.coerce.number().int().min(1).max(500).default(100),
  before: z.coerce.number().int().positive().optional(),
});

export type NormalizedMarketSnapshotInput = z.infer<typeof normalizedMarketSnapshotSchema>;
export type TokenListQuery = z.infer<typeof tokenListQuerySchema>;
export type ObservationsQuery = z.infer<typeof observationsQuerySchema>;
export type OhlcvQuery = z.infer<typeof ohlcvQuerySchema>;
