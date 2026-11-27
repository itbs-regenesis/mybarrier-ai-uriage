import postgres from 'postgres';
import { drizzle, type PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import * as schema from './schema';
import { env } from '../env';

export type Db = PostgresJsDatabase<typeof schema>;
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

type Holder = { sql: postgres.Sql; db: Db; schema: typeof schema };
const g = globalThis as unknown as { __skinbarrierDb?: Holder };

/**
 * One pool per process, kept across dev hot reloads. When the schema module itself was reloaded (a
 * schema change while `next dev` runs), the pool and the Drizzle instance are rebuilt: a Drizzle
 * instance built from the previous schema fails on every write.
 */
export function db(): Db {
  const held = g.__skinbarrierDb;
  if (held && held.schema !== schema) {
    void held.sql.end({ timeout: 5 }).catch(() => {});
    g.__skinbarrierDb = undefined;
  }
  if (!g.__skinbarrierDb) {
    const sql = postgres(env().DATABASE_URL, {
      max: 10,
      idle_timeout: 30,
      connect_timeout: 10,
      onnotice: () => {},
    });
    g.__skinbarrierDb = { sql, db: drizzle(sql, { schema, casing: 'snake_case' }), schema };
  }
  return g.__skinbarrierDb.db;
}

export async function closeDb(): Promise<void> {
  if (g.__skinbarrierDb) {
    await g.__skinbarrierDb.sql.end({ timeout: 5 });
    g.__skinbarrierDb = undefined;
  }
}

export { schema };
