import { createHash } from 'node:crypto';
import { eq } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import { consentFullText, consent, products as productCopy } from '@/copy/id';
import { PRODUCT_KEYS } from '@/domain/recommendation';
import { uuidv7 } from '@/domain/uuid';
import * as schema from './db/schema';

/**
 * Idempotent seed: products (from the prototype map), the consent draft, default settings, and
 * fixture stores. Runs as the migrator role (the app role cannot write consent versions).
 * Existing rows are never overwritten, so admin edits survive a re-seed.
 */

/** Guardian SKU names (Tractivity master, read-only reference) used as SKU codes; no prices. */
export const PRODUCT_SKUS: Record<(typeof PRODUCT_KEYS)[number], { sku: string; image: string }> = {
  thermal: { sku: 'EAU THERMALE SP 50ML', image: '/assets/product-thermal.png' },
  serum: { sku: 'CICA DAILY SERUM B', image: '/assets/product-serum.png' },
  gel: { sku: 'CICA DAILY GEL-CREAM T', image: '/assets/product-gel.png' },
  bariederm: { sku: 'BARIEDERM CICA-CREAM T 40 ML', image: '/assets/product-bariederm.png' },
  hyseacClean: { sku: 'HYSEAC GEL NETTOYANT T 150ML', image: '/assets/product-hyseac-clean.png' },
  hyseac3: { sku: 'HYSEAC 3-REGUL+ T', image: '/assets/product-hyseac3.jpg' },
  depiderm: { sku: 'DEPIDERM BOOSTER SERUM B', image: '/assets/product-depiderm.jpg' },
  xemose: { sku: 'XEMOSE C8+ SOOTHING BALM T 200 ML', image: '/assets/product-xemose.png' },
};

/** Fixture stores for development and the pilot rehearsal; the owner imports the real list (O14). */
export const FIXTURE_STORES = [
  { name: 'Guardian Grand Indonesia (contoh)', guardianName: 'GUARDIAN GRAND INDONESIA', city: 'Jakarta' },
  {
    name: 'Guardian Pondok Indah Mall (contoh)',
    guardianName: 'GUARDIAN PONDOK INDAH MALL',
    city: 'Jakarta',
  },
  { name: 'Guardian Tunjungan Plaza (contoh)', guardianName: 'GUARDIAN TUNJUNGAN PLAZA', city: 'Surabaya' },
];

export function consentSha256(): string {
  return createHash('sha256').update(consentFullText(), 'utf8').digest('hex');
}

export async function seed(db: PostgresJsDatabase<typeof schema>, opts: { fixtureStores: boolean }) {
  const report = { products: 0, consent: 0, stores: 0, settings: 0 };
  await db.transaction(async (tx) => {
    for (const [i, key] of PRODUCT_KEYS.entries()) {
      const c = productCopy[key];
      const r = await tx
        .insert(schema.products)
        .values({
          key,
          skuCode: PRODUCT_SKUS[key].sku,
          name: c.name,
          category: c.category,
          descriptionId: c.description,
          image: PRODUCT_SKUS[key].image,
          sortOrder: i,
        })
        .onConflictDoNothing()
        .returning({ key: schema.products.key });
      report.products += r.length;
    }
    const existing = await tx
      .select({ sha: schema.consentVersions.sha256 })
      .from(schema.consentVersions)
      .where(eq(schema.consentVersions.version, consent.version));
    if (!existing[0]) {
      await tx.insert(schema.consentVersions).values({
        id: uuidv7(),
        version: consent.version,
        language: 'id',
        fullText: consentFullText(),
        sha256: consentSha256(),
        status: 'draft',
      });
      report.consent = 1;
    } else if (existing[0].sha !== consentSha256()) {
      throw new Error(
        `Consent text for version ${consent.version} changed in src/copy/id.ts: bump consent.version`,
      );
    }
    const s = await tx
      .insert(schema.appSettings)
      .values({ key: 'app', value: { aiEnabled: true, aiDailyCallCap: null, aiMonthlyBudgetUsd: null } })
      .onConflictDoNothing()
      .returning({ key: schema.appSettings.key });
    report.settings = s.length;
    if (opts.fixtureStores) {
      for (const st of FIXTURE_STORES) {
        const r = await tx
          .insert(schema.stores)
          .values({ id: uuidv7(), ...st })
          .onConflictDoNothing()
          .returning({ id: schema.stores.id });
        report.stores += r.length;
      }
    }
  });
  return report;
}
