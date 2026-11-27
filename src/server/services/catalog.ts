import { asc, eq } from 'drizzle-orm';
import { db } from '../db/client';
import { products } from '../db/schema';

export type ProductDto = {
  key: string;
  skuCode: string;
  name: string;
  category: string;
  description: string;
  image: string;
  active: boolean;
};

export async function listProducts(onlyActive = false): Promise<ProductDto[]> {
  const q = db().select().from(products).orderBy(asc(products.sortOrder));
  const rows = onlyActive ? await q.where(eq(products.active, true)) : await q;
  return rows.map((p) => ({
    key: p.key,
    skuCode: p.skuCode,
    name: p.name,
    category: p.category,
    description: p.descriptionId,
    image: p.image,
    active: p.active,
  }));
}

export async function activeProductKeys(): Promise<Set<string>> {
  const rows = await db().select({ key: products.key }).from(products).where(eq(products.active, true));
  return new Set(rows.map((r) => r.key));
}
