import { and, count, desc, eq, gte, lt, sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { consent } from '@/copy/id';
import type { LeadBody } from '@/domain/api';
import { formatPhone } from '@/domain/contact';
import type { LeadExportRow } from '@/domain/csv';
import { DA_NAMES, GUARDIAN_STORES } from '@/domain/event';
import { db, type Db, type Tx } from '../db/client';
import { consultations, leads, outcomes, products, results } from '../db/schema';
import { jakartaDay } from './days';

/**
 * Customer leads (D115, D117): the optional contact data given on the outcome page, and the admin view
 * that joins it with the transaction. Personal data: nothing from here goes to the logs or the audit log.
 */

/** One lead per consultation; the latest entries win. The caller has checked the consultation exists. */
export async function saveLead(q: Db | Tx, consultationId: string, lead: LeadBody): Promise<void> {
  const values = {
    name: lead.name,
    phone: lead.phone,
    email: lead.email,
    marketingOptIn: lead.marketing,
    consentVersion: consent.version,
  };
  await q
    .insert(leads)
    .values({ consultationId, ...values })
    .onConflictDoUpdate({
      target: leads.consultationId,
      set: {
        ...values,
        updatedAt: new Date(),
        // A different address has not received the report.
        emailSentAt: sql`case when ${leads.email} = ${lead.email} then ${leads.emailSentAt} else null end`,
      },
    });
}

export async function markLeadEmailed(q: Db | Tx, consultationId: string): Promise<void> {
  await q
    .update(leads)
    .set({ emailSentAt: new Date(), updatedAt: new Date() })
    .where(eq(leads.consultationId, consultationId));
}

const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const LeadFilterSchema = z
  .object({
    from: dateStr.optional(),
    to: dateStr.optional(),
    store: z.enum(GUARDIAN_STORES).optional(),
    da: z.enum(DA_NAMES).optional(),
    page: z.coerce.number().int().min(1).max(100000).default(1),
  })
  .strict();
export type LeadFilter = z.infer<typeof LeadFilterSchema>;

export const LEAD_PAGE_SIZE = 25;
const MAX_EXPORT = 50000;

function where(f: LeadFilter): SQL | undefined {
  const conds: SQL[] = [];
  if (f.from) conds.push(gte(leads.createdAt, jakartaDay(f.from)));
  if (f.to) conds.push(lt(leads.createdAt, jakartaDay(f.to, 1)));
  if (f.store) conds.push(eq(outcomes.storeName, f.store));
  if (f.da) conds.push(eq(outcomes.daName, f.da));
  return conds.length ? and(...conds) : undefined;
}

function query(f: LeadFilter) {
  return db()
    .select({
      id: leads.consultationId,
      createdAt: leads.createdAt,
      name: leads.name,
      phone: leads.phone,
      email: leads.email,
      marketing: leads.marketingOptIn,
      emailSentAt: leads.emailSentAt,
      storeName: outcomes.storeName,
      daName: outcomes.daName,
      ageRange: consultations.ageRange,
      profile: results.finalProfile,
      concern: results.concern,
      skus: results.recommendedSkus,
      purchase: outcomes.purchase,
      skuCount: outcomes.skuCount,
      basketIdr: outcomes.basketIdr,
      reward: outcomes.reward,
      notes: outcomes.notes,
    })
    .from(leads)
    .innerJoin(consultations, eq(consultations.id, leads.consultationId))
    .innerJoin(results, eq(results.consultationId, leads.consultationId))
    .leftJoin(outcomes, eq(outcomes.consultationId, leads.consultationId))
    .where(where(f))
    .orderBy(desc(leads.createdAt));
}

async function productNames(): Promise<(keys: readonly string[]) => string> {
  const rows = await db().select({ key: products.key, name: products.name }).from(products);
  const names = new Map(rows.map((r) => [r.key, r.name]));
  return (keys) => keys.map((k) => names.get(k) ?? k).join(', ');
}

export async function listLeads(f: LeadFilter) {
  const [total] = await db()
    .select({ n: count() })
    .from(leads)
    .leftJoin(outcomes, eq(outcomes.consultationId, leads.consultationId))
    .where(where(f));
  const rows = await query(f)
    .limit(LEAD_PAGE_SIZE)
    .offset((f.page - 1) * LEAD_PAGE_SIZE);
  const names = await productNames();
  const n = total?.n ?? 0;
  return {
    rows: rows.map(({ skus, phone, emailSentAt, ...r }) => ({
      ...r,
      phone: formatPhone(phone),
      emailed: emailSentAt !== null,
      products: names(skus),
    })),
    total: n,
    page: f.page,
    pages: Math.max(1, Math.ceil(n / LEAD_PAGE_SIZE)),
  };
}

const wib = new Intl.DateTimeFormat('sv-SE', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'Asia/Jakarta',
});
const yesNo = (v: boolean | null) => (v === null ? '' : v ? 'yes' : 'no');

export async function exportLeadRows(f: LeadFilter): Promise<LeadExportRow[]> {
  const rows = await query(f).limit(MAX_EXPORT);
  const names = await productNames();
  return rows.map((r) => ({
    timestamp_wib: wib.format(r.createdAt),
    name: r.name,
    phone: formatPhone(r.phone),
    email: r.email,
    marketing_opt_in: yesNo(r.marketing),
    report_emailed: yesNo(r.emailSentAt !== null),
    store: r.storeName,
    da: r.daName,
    age_range: r.ageRange,
    profile: r.profile,
    concern: r.concern,
    recommended_products: names(r.skus),
    purchase: yesNo(r.purchase),
    sku_count: r.skuCount,
    basket_idr: r.basketIdr,
    reward: r.reward,
    notes: r.notes,
    consultation_id: r.id,
  }));
}
