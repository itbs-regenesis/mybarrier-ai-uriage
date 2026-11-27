import { seed } from '../src/server/seed';
import { scriptDb } from './lib/db';

/**
 * Seeds products, the consent draft, and default settings (idempotent). The Guardian store list and
 * the DA names are code constants in src/domain/event.ts, not database rows.
 */
async function main() {
  const { sql, db } = scriptDb('migrator');
  try {
    const report = await seed(db);
    console.log(JSON.stringify({ event: 'db.seed', status: 'ok', ...report }));
  } finally {
    await sql.end();
  }
}

main().catch((err) => {
  console.error(JSON.stringify({ event: 'db.seed', status: 'failed', message: String(err?.message ?? err) }));
  process.exit(1);
});
