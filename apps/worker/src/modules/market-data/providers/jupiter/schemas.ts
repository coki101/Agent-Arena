import { z } from 'zod';

export const jupiterPriceRowSchema = z.object({
  usdPrice: z.number().finite().nonnegative(),
  blockId: z.number().int().nonnegative().nullable().optional(),
  decimals: z.number().int().min(0).max(255).nullable().optional(),
  priceChange24h: z.number().finite().nullable().optional(),
  liquidity: z.number().finite().nonnegative().nullable().optional(),
  createdAt: z.string().optional(),
}).passthrough();

export const jupiterPriceResponseSchema = z.record(z.string(), jupiterPriceRowSchema);

export type JupiterPriceRow = z.infer<typeof jupiterPriceRowSchema>;
