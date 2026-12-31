import { z } from 'zod';

export const agentSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  description: z.string(),
  status: z.enum(['pending', 'active', 'disabled']),
  strategyVersion: z.string(),
});

export const apiMetaSchema = z.object({
  timestamp: z.string().datetime(),
  version: z.string(),
  environment: z.string(),
  requestId: z.string().optional(),
});

export const systemComponentStatusSchema = z.object({
  status: z.enum(['healthy', 'degraded', 'unavailable']),
  message: z.string(),
});

export const systemStatusSchema = z.object({
  status: z.enum(['healthy', 'degraded']),
  api: systemComponentStatusSchema,
  database: systemComponentStatusSchema,
  workersAI: z.object({
    configured: z.boolean(),
    inferenceChecked: z.literal(false),
  }),
  environment: z.string(),
  lastCheckedAt: z.string().datetime(),
  marketData: z.object({
    enabled: z.boolean(),
    lastRunAt: z.string().datetime().nullable(),
    lastRunStatus: z.string().nullable(),
    tokensCount: z.number().int().nonnegative(),
    poolsCount: z.number().int().nonnegative(),
    observationsCount: z.number().int().nonnegative(),
    providers: z.array(z.object({
      provider: z.enum(['dexscreener', 'geckoterminal', 'jupiter', 'helius']),
      enabled: z.boolean(),
      status: z.enum(['healthy', 'degraded', 'disabled', 'missing_credentials', 'rate_limited', 'unavailable', 'unknown']),
      credentials: z.enum(['present', 'missing', 'not_required']),
      lastRequestAt: z.string().datetime().nullable(),
      lastSuccessAt: z.string().datetime().nullable(),
      lastErrorAt: z.string().datetime().nullable(),
      lastStatusCode: z.number().int().nullable(),
      lastErrorCode: z.string().nullable(),
      consecutiveErrors: z.number().int().nonnegative(),
      cooldownUntil: z.string().datetime().nullable(),
      requestsLastHour: z.number().int().nonnegative(),
      rateLimitsLastHour: z.number().int().nonnegative(),
    })),
  }).optional(),
});

export const apiSuccessSchema = <T extends z.ZodType>(dataSchema: T) =>
  z.object({
    ok: z.literal(true),
    data: dataSchema,
    meta: apiMetaSchema,
  });

export const apiFailureSchema = z.object({
  ok: z.literal(false),
  error: z.object({
    code: z.string(),
    message: z.string(),
  }),
  meta: apiMetaSchema,
});
