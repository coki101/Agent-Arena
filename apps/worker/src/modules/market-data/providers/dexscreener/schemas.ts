import { z } from 'zod';

const looseString = z.string().nullable().optional();

export const dexTokenProfileSchema = z.object({
  chainId: z.string().optional(),
  tokenAddress: z.string().optional(),
  url: looseString,
  icon: looseString,
  description: looseString,
  links: z.array(z.object({
    type: looseString,
    label: looseString,
    url: z.string().optional(),
  }).passthrough()).optional(),
}).passthrough();

export const dexBoostSchema = z.object({
  chainId: z.string().optional(),
  tokenAddress: z.string().optional(),
  amount: z.number().finite().nonnegative().optional(),
  totalAmount: z.number().finite().nonnegative().optional(),
  url: looseString,
  description: looseString,
}).passthrough();

export const dexTokenSchema = z.object({
  address: z.string(),
  name: looseString,
  symbol: looseString,
}).passthrough();

const numberMap = z.record(z.string(), z.union([z.number(), z.string()]).nullable().optional());

export const dexPairSchema = z.object({
  chainId: z.string().optional(),
  dexId: looseString,
  url: looseString,
  pairAddress: z.string().optional(),
  baseToken: dexTokenSchema,
  quoteToken: dexTokenSchema,
  priceUsd: z.union([z.string(), z.number()]).nullable().optional(),
  volume: numberMap.optional(),
  txns: z.record(z.string(), z.object({
    buys: z.number().finite().nullable().optional(),
    sells: z.number().finite().nullable().optional(),
  }).passthrough()).optional(),
  priceChange: numberMap.optional(),
  liquidity: z.object({
    usd: z.union([z.string(), z.number()]).nullable().optional(),
    base: z.union([z.string(), z.number()]).nullable().optional(),
    quote: z.union([z.string(), z.number()]).nullable().optional(),
  }).passthrough().nullable().optional(),
  fdv: z.union([z.string(), z.number()]).nullable().optional(),
  marketCap: z.union([z.string(), z.number()]).nullable().optional(),
  pairCreatedAt: z.number().finite().nullable().optional(),
  boosts: z.object({ active: z.number().finite().nullable().optional() }).passthrough().optional(),
}).passthrough();

export type DexTokenProfile = z.infer<typeof dexTokenProfileSchema>;
export type DexBoost = z.infer<typeof dexBoostSchema>;
export type DexPair = z.infer<typeof dexPairSchema>;
