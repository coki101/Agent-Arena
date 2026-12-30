import { index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';

export const systemMetadata = sqliteTable(
  'system_metadata',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    key: text('key').notNull(),
    value: text('value').notNull(),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [uniqueIndex('system_metadata_key_unique').on(table.key)],
);

export const agents = sqliteTable(
  'agents',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    description: text('description').notNull(),
    status: text('status', { enum: ['pending', 'active', 'disabled'] }).notNull(),
    strategyVersion: text('strategy_version').notNull(),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    uniqueIndex('agents_name_unique').on(table.name),
    index('agents_status_idx').on(table.status),
  ],
);

export const systemEvents = sqliteTable(
  'system_events',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    eventType: text('event_type').notNull(),
    severity: text('severity', { enum: ['info', 'warning', 'error'] }).notNull(),
    message: text('message').notNull(),
    metadata: text('metadata'),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    index('system_events_created_at_idx').on(table.createdAt),
    index('system_events_type_idx').on(table.eventType),
    uniqueIndex('system_events_type_time_unique').on(table.eventType, table.createdAt),
  ],
);
