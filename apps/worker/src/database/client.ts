import { drizzle } from 'drizzle-orm/d1';
import * as schema from './schema.js';

export const createDatabase = (binding: D1Database) => drizzle(binding, { schema });
