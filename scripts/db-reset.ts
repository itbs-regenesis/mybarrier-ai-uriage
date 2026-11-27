import { migrate } from 'drizzle-orm/postgres-js/migrator';
import { seed } from '../src/server/seed';
import { flag, scriptDb } from './lib/db';

/**
 * LOCAL DEVELOPMENT ONLY: drops everything in the database and rebuilds it (migrations and seed).
 * Refuses unless the database host is localhost or 127.0.0.1 and --yes is given.
 *   npm run db:reset -- --yes
 */
export const RESET_SQL = `
  DROP SCHEMA IF EXISTS drizzle CASCADE;
  DROP SCHEMA IF EXISTS public CASCADE;
  CREATE SCHEMA public;
  REVOKE ALL ON SCHEMA public FROM PUBLIC;
  GRANT USAGE ON SCHEMA public TO skinbarrier_app;
  ALTER DEFAULT PRIVILEGES FOR ROLE skinbarrier_migrator IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO skinbarrier_app;
  ALTER DEFAULT PRIVILEGES FOR ROLE skinbarrier_migrator IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO skinbarrier_app;
`;

async function main() {
  const url = process.env.MIGRATOR_DATABASE_URL ?? process.env.DATABASE_URL ?? '';
  const host = (() => {
    try {
      return new URL(url).hostname;
    } catch {
      return '';
    }
  })();
  if (!['localhost', '127.0.0.1'].includes(host) || process.env.NODE_ENV === 'production') {
    throw new Error('db:reset only runs against a local database');
  }
  if (!flag('yes')) throw new Error('This deletes every row. Pass --yes to confirm.');
  const { sql, db } = scriptDb('migrator');
  try {
    await sql.unsafe(RESET_SQL);
    await migrate(db, { migrationsFolder: 'db/migrations' });
    const report = await seed(db);
    console.log(JSON.stringify({ event: 'db.reset', status: 'ok', ...report }));
  } finally {
    await sql.end();
  }
}

if (process.argv[1]?.includes('db-reset')) {
  main().catch((err) => {
    console.error(
      JSON.stringify({ event: 'db.reset', status: 'failed', message: String(err?.message ?? err) }),
    );
    process.exit(1);
  });
}
