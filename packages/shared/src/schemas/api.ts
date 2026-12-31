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
