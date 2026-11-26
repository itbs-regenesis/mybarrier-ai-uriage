import { readFileSync } from 'node:fs';
import { sql as dsql } from 'drizzle-orm';
import { stores, auditLog } from '../src/server/db/schema';
import { uuidv7 } from '../src/domain/uuid';
import { arg, flag, scriptDb } from './lib/db';

/**
 * Imports the store master from CSV (UTF-8, header row):
 *   name,guardian_name,city[,active]
 * `name` is the Regenesis name, `guardian_name` the name Guardian uses (same two-name model as Tractivity).
 * Dry run by default; --apply writes. Existing stores (same name, case-insensitive) are updated.
 *   npm run stores:import -- --file stores.csv [--apply]
 */

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  const s = text.replace(/^﻿/, '');
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]!;
    if (quoted) {
      if (ch === '"' && s[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',' || ch === ';') {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && s[i + 1] === '\n') i++;
      row.push(field);
      if (row.some((f) => f.trim() !== '')) rows.push(row);
      row = [];
      field = '';
    } else field += ch;
  }
  row.push(field);
  if (row.some((f) => f.trim() !== '')) rows.push(row);
  return rows;
}

async function main() {
  const file = arg('file');
  if (!file) throw new Error('Give --file <stores.csv>');
  const rows = parseCsv(readFileSync(file, 'utf8'));
  const header = rows.shift()?.map((h) => h.trim().toLowerCase()) ?? [];
  const idx = (n: string) => header.indexOf(n);
  if (idx('name') < 0 || idx('guardian_name') < 0)
    throw new Error('Header must contain name and guardian_name');
  const items = rows.map((r, n) => {
    const name = (r[idx('name')] ?? '').trim();
    const guardianName = (r[idx('guardian_name')] ?? '').trim();
    const city = idx('city') >= 0 ? (r[idx('city')] ?? '').trim() : '';
    const activeRaw = idx('active') >= 0 ? (r[idx('active')] ?? '').trim().toLowerCase() : '';
    if (name.length < 2 || guardianName.length < 2)
      throw new Error(`Row ${n + 2}: name and guardian_name are required`);
    return { name, guardianName, city, active: !['0', 'false', 'no', 'tidak'].includes(activeRaw) };
  });
  const apply = flag('apply');
  const { sql, db } = scriptDb('app');
  let created = 0;
  let updated = 0;
  try {
    await db.transaction(async (tx) => {
      for (const it of items) {
        const found = await tx
          .select({ id: stores.id })
          .from(stores)
          .where(dsql`lower(${stores.name}) = ${it.name.toLowerCase()}`);
        if (found[0]) {
          updated++;
          if (apply)
            await tx
              .update(stores)
              .set(it)
              .where(dsql`id = ${found[0].id}`);
        } else {
          created++;
          if (apply) await tx.insert(stores).values({ id: uuidv7(), ...it });
        }
      }
      if (apply)
        await tx
          .insert(auditLog)
          .values({ actorId: null, action: 'store.import_cli', detail: { created, updated } });
    });
    console.log(
      JSON.stringify({
        event: 'stores.import',
        mode: apply ? 'apply' : 'dry-run',
        rows: items.length,
        created,
        updated,
      }),
    );
  } finally {
    await sql.end();
  }
}

if (process.argv[1]?.includes('import-stores')) {
  main().catch((err) => {
    console.error(
      JSON.stringify({ event: 'stores.import', status: 'failed', message: String(err?.message ?? err) }),
    );
    process.exit(1);
  });
}
