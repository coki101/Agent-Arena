import { createDatabase } from '../database/client.js';
import { systemEvents, systemMetadata } from '../database/schema.js';
import { getMarketDataConfig } from '../modules/market-data/config.js';
import { MarketDataRepository } from '../modules/market-data/repository.js';
import { runMarketDataIngestion } from '../modules/market-data/ingestion.js';
import { PredictionRepository } from '../modules/evaluation/repository.js';
import { log } from '../utils/logger.js';
import type { WorkerEnv } from '../env.js';

const DEX_CRON = '*/5 * * * *';
const GECKO_CRON = '2-59/5 * * * *';
const JUPITER_CRON = '1-59/5 * * * *';
const HELIUS_AND_CLEANUP_CRON = '0 3 * * *';

export const recordScheduledExecution = async (
  scheduledTime: number,
  cron: string,
  env: WorkerEnv['Bindings'],
): Promise<void> => {
  const timestamp = new Date(scheduledTime).toISOString();
  const database = createDatabase(env.DB);
  await database
    .insert(systemEvents)
    .values({
      eventType: 'scheduler.execution',
      severity: 'info',
      message: 'Scheduled Agent Arena job started.',
      metadata: JSON.stringify({ cron, scheduledTime: timestamp }),
      createdAt: timestamp,
    })
    .onConflictDoNothing();
  await database
    .insert(systemMetadata)
    .values({
      key: 'last_scheduler_execution_at',
      value: timestamp,
      createdAt: timestamp,
      updatedAt: timestamp,
    })
    .onConflictDoUpdate({
      target: systemMetadata.key,
      set: { value: timestamp, updatedAt: timestamp },
    });
};

export const scheduledHandler = async (
  controller: ScheduledController,
  env: WorkerEnv['Bindings'],
): Promise<void> => {
  const repository = new MarketDataRepository(env.DB);
  const config = getMarketDataConfig(env);
  const cron = controller.cron;

  try {
    await recordScheduledExecution(controller.scheduledTime, cron, env);

    const evaluation = await new PredictionRepository(env.DB).evaluateMatured(new Date(controller.scheduledTime));
    if (evaluation.evaluated > 0 || evaluation.unavailable > 0) {
      log({
        level: 'info',
        message: 'agent predictions evaluated',
        evaluated: evaluation.evaluated,
        unavailable: evaluation.unavailable,
      });
    }

    const stage = cron === DEX_CRON
      ? 'dex_discovery'
      : cron === GECKO_CRON
        ? 'gecko_discovery'
        : cron === JUPITER_CRON
          ? 'jupiter_crosscheck'
          : cron === HELIUS_AND_CLEANUP_CRON
            ? 'helius_validation'
            : null;

    if (stage && config.ingestionEnabled) {
      const result = await runMarketDataIngestion(env, { jobType: stage, stage });
      log({
        level: result.status === 'failed' ? 'error' : 'info',
        message: 'scheduled market-data ingestion completed',
        runId: result.runId,
        status: result.status,
        tokensDiscovered: result.metrics.tokensDiscovered,
        poolsDiscovered: result.metrics.poolsDiscovered,
        observationsSaved: result.metrics.observationsSaved,
        candlesSaved: result.metrics.candlesSaved,
        errorsCount: result.metrics.errorsCount,
      });
      if (cron !== HELIUS_AND_CLEANUP_CRON) return;
    }

    if (cron === HELIUS_AND_CLEANUP_CRON) {
      const result = await repository.cleanup({
        cacheDays: config.retentionDays.cache,
        usageDays: config.retentionDays.usage,
        runDays: config.retentionDays.runs,
        eventDays: config.retentionDays.events,
      });
      log({
        level: 'info',
        message: 'market-data retention cleanup completed',
        cacheRows: result.cache,
        usageRows: result.usage,
        runRows: result.runs,
        expiredLocks: result.locks,
        apiRateLimitBuckets: result.apiBuckets,
        systemEvents: result.events,
        providerTokenStatuses: result.tokenStatuses,
      });
      return;
    }

    log({
      level: 'warning',
      message: 'unrecognized scheduled cron expression',
      cron,
    });
  } catch (error) {
    log({
      level: 'error',
      message: 'scheduled market-data job failed',
      cron,
      errorName: error instanceof Error ? error.name : 'UnknownError',
    });
    throw error;
  }
};
