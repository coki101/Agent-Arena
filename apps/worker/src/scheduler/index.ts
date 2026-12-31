import { createDatabase } from '../database/client.js';
import { systemEvents, systemMetadata } from '../database/schema.js';
import { log } from '../utils/logger.js';
import type { WorkerEnv } from '../env.js';

export const recordScheduledExecution = async (
  scheduledTime: number,
  env: WorkerEnv['Bindings'],
): Promise<void> => {
  const timestamp = new Date(scheduledTime).toISOString();
  const database = createDatabase(env.DB);

  await database
    .insert(systemEvents)
    .values({
      eventType: 'scheduler.execution',
      severity: 'info',
      message: 'Scheduled handler executed. No agents or external providers were invoked.',
      metadata: JSON.stringify({ scheduledTime: timestamp }),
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
  try {
    await recordScheduledExecution(controller.scheduledTime, env);
    log({
      level: 'info',
      message: 'scheduled execution recorded',
      scheduledTime: new Date(controller.scheduledTime).toISOString(),
    });
  } catch (error) {
    log({
      level: 'error',
      message: 'scheduled execution could not be recorded',
      errorName: error instanceof Error ? error.name : 'UnknownError',
    });
    throw error;
  }
};
