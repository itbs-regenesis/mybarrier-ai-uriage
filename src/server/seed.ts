import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { eq } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import { consentFullText, consent, products as productCopy } from '@/copy/id';
import { PRODUCT_KEYS } from '@/domain/recommendation';
import { uuidv7 } from '@/domain/uuid';
import * as schema from './db/schema';

/**
 * Idempotent seed: products (from the prototype map), the consent draft, default settings, and
 * nothing else (no stores or users in the event edition). Runs as the migrator role (the app role cannot write consent versions).
 * Existing rows are never overwritten, so admin edits survive a re-seed.
 */

/** Guardian SKU names (Tractivity master, read-only reference) used as SKU codes; no prices. */
export const PRODUCT_SKUS: Record<(typeof PRODUCT_KEYS)[number], { sku: string; image: string }> = {
  thermal: { sku: 'EAU THERMALE SP 50ML', image: '/assets/product-thermal.png' },
  serum: { sku: 'CICA DAILY SERUM B', image: '/assets/product-serum.png' },
  gel: { sku: 'CICA DAILY GEL-CREAM T', image: '/assets/product-gel.png' },
  bariederm: { sku: 'BARIEDERM CICA-CREAM T 40 ML', image: '/assets/product-bariederm.png' },
  hyseacClean: { sku: 'HYSEAC GEL NETTOYANT T 150ML', image: '/assets/product-hyseac-clean.png' },
  hyseac3: { sku: 'HYSEAC 3-REGUL+ T', image: '/assets/product-hyseac3.png' },
  depiderm: { sku: 'DEPIDERM BOOSTER SERUM B', image: '/assets/product-depiderm.png' },
  xemose: { sku: 'XEMOSE C8+ SOOTHING BALM T 200 ML', image: '/assets/product-xemose.png' },
  bariedermClean: { sku: 'BARIEDERM CICA CLEANSING GEL T', image: '/assets/product-bariederm-clean.png' },
  depidermClean: { sku: 'DEPIDERM CLEANSING FOAM T', image: '/assets/product-depiderm-clean.png' },
  xemoseClean: { sku: 'XEMOSE C8+ CLEANSING OIL T', image: '/assets/product-xemose-clean.png' },
  hyseacSerum: { sku: 'HYSEAC SERUM B', image: '/assets/product-hyseac-serum.png' },
  bariesunMat: { sku: 'BARIESUN SPF50+ MATIF FLUID T', image: '/assets/product-bariesun-mat.png' },
  bariesunAqua: { sku: 'BARIESUN SPF50+ AQUA FLUID', image: '/assets/product-bariesun-aqua.png' },
};

/** The image path when the asset ships with the app, else '' (the UI then shows a neutral mark). */
function shippedImage(image: string): string {
  return existsSync(path.join(process.cwd(), 'public', image)) ? image : '';
}

export function consentSha256(): string {
  return createHash('sha256').update(consentFullText(), 'utf8').digest('hex');
}

export async function seed(db: PostgresJsDatabase<typeof schema>) {
  const report = { products: 0, consent: 0, settings: 0 };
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
          image: shippedImage(PRODUCT_SKUS[key].image),
          sortOrder: i,
        })
        .onConflictDoNothing()
        .returning({ key: schema.products.key });
      report.products += r.length;
      // Image paths belong to the code (assets ship with it); keep existing rows in step.
      await tx
        .update(schema.products)
        .set({ image: shippedImage(PRODUCT_SKUS[key].image) })
        .where(eq(schema.products.key, key));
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
  });
  return report;
}
