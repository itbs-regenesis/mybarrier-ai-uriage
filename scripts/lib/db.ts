import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import * as schema from '../../src/server/db/schema';

/** Database connection for one-shot scripts. `migrator` uses MIGRATOR_DATABASE_URL (falls back to DATABASE_URL). */
export function scriptDb(role: 'app' | 'migrator' = 'app') {
  const url =
    role === 'migrator'
      ? (process.env.MIGRATOR_DATABASE_URL ?? process.env.DATABASE_URL)
      : process.env.DATABASE_URL;
  if (!url) throw new Error(role === 'migrator' ? 'Set MIGRATOR_DATABASE_URL' : 'Set DATABASE_URL');
  const sql = postgres(url, { max: 2, onnotice: () => {} });
  return { sql, db: drizzle(sql, { schema, casing: 'snake_case' }) };
}

export function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

export function flag(name: string): boolean {
  return process.argv.includes(`--${name}`);
}
