import { seed } from '../src/server/seed';
import { flag, scriptDb } from './lib/db';

/**
 * Seeds products, the consent draft, and default settings. Fixture stores only with --fixtures
 * (development and rehearsal; the real store list comes from scripts/import-stores.ts).
 */
async function main() {
  const { sql, db } = scriptDb('migrator');
  try {
    const report = await seed(db, { fixtureStores: flag('fixtures') });
    console.log(JSON.stringify({ event: 'db.seed', status: 'ok', ...report }));
  } finally {
    await sql.end();
  }
}

main().catch((err) => {
  console.error(JSON.stringify({ event: 'db.seed', status: 'failed', message: String(err?.message ?? err) }));
  process.exit(1);
});
