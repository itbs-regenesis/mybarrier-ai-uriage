import { migrate } from 'drizzle-orm/postgres-js/migrator';
import { scriptDb } from './lib/db';

/** Applies pending migrations in db/migrations as the migrator role. Safe to run repeatedly. */
async function main() {
  const { sql, db } = scriptDb('migrator');
  try {
    await migrate(db, { migrationsFolder: 'db/migrations' });
    console.log(JSON.stringify({ event: 'db.migrate', status: 'ok' }));
  } finally {
    await sql.end();
  }
}

main().catch((err) => {
  console.error(
    JSON.stringify({ event: 'db.migrate', status: 'failed', message: String(err?.message ?? err) }),
  );
  process.exit(1);
});
