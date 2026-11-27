import { and, avg, count, desc, eq, gte, lt, sql, sum, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { PROFILES } from '@/domain/questionnaire';
import { DA_NAMES, GUARDIAN_STORES } from '@/domain/event';
import type { ExportRow } from '@/domain/csv';
import { db } from '../db/client';
import { aiUsage, auditLog, consultations, outcomes, products, results } from '../db/schema';
import { audit } from '../audit';
import { Errors } from '../http/errors';
import { aiAvailability, jakartaPeriodStarts } from './photo';

const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const OutcomeFilterSchema = z
  .object({
    from: dateStr.optional(),
    to: dateStr.optional(),
    store: z.enum(GUARDIAN_STORES).optional(),
    da: z.enum(DA_NAMES).optional(),
    profile: z.enum(PROFILES).optional(),
    page: z.coerce.number().int().min(1).max(100000).default(1),
  })
  .strict();
export type OutcomeFilter = z.infer<typeof OutcomeFilterSchema>;

export const PAGE_SIZE = 25;

/** Date strings are Asia/Jakarta calendar days; `to` is inclusive. */
function jakartaDay(d: string, addDays = 0): Date {
  const [y, m, day] = d.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, day + addDays) - 7 * 3600_000);
}

function where(f: OutcomeFilter): SQL | undefined {
  const conds: SQL[] = [];
  if (f.from) conds.push(gte(consultations.startedAt, jakartaDay(f.from)));
  if (f.to) conds.push(lt(consultations.startedAt, jakartaDay(f.to, 1)));
  if (f.store) conds.push(eq(outcomes.storeName, f.store));
  if (f.da) conds.push(eq(outcomes.daName, f.da));
  if (f.profile) conds.push(eq(results.finalProfile, f.profile));
  return conds.length ? and(...conds) : undefined;
}

function baseQuery() {
  return db()
    .select({
      id: consultations.id,
      startedAt: consultations.startedAt,
      storeName: outcomes.storeName,
      daName: outcomes.daName,
      ageRange: consultations.ageRange,
      offline: consultations.offline,
      profile: results.finalProfile,
      basis: results.basis,
      score: results.questionnaireScore,
      concern: results.concern,
      purchase: outcomes.purchase,
      skuCount: outcomes.skuCount,
      basketIdr: outcomes.basketIdr,
      reward: outcomes.reward,
      notes: outcomes.notes,
    })
    .from(consultations)
    .innerJoin(results, eq(results.consultationId, consultations.id))
    .leftJoin(outcomes, eq(outcomes.consultationId, consultations.id));
}

export async function listOutcomes(f: OutcomeFilter) {
  const w = where(f);
  const [total] = await db()
    .select({ n: count() })
    .from(consultations)
    .innerJoin(results, eq(results.consultationId, consultations.id))
    .leftJoin(outcomes, eq(outcomes.consultationId, consultations.id))
    .where(w);
  const rows = await baseQuery()
    .where(w)
    .orderBy(desc(consultations.startedAt))
    .limit(PAGE_SIZE)
    .offset((f.page - 1) * PAGE_SIZE);
  const n = total?.n ?? 0;
  return { rows, total: n, page: f.page, pages: Math.max(1, Math.ceil(n / PAGE_SIZE)) };
}

export async function exportRows(f: OutcomeFilter): Promise<ExportRow[]> {
  const rows = await baseQuery().where(where(f)).orderBy(desc(consultations.startedAt)).limit(50000);
  return rows.map((r) => ({
    consultation_id: r.id,
    timestamp: r.startedAt.toISOString(),
    store: r.storeName,
    da: r.daName,
    age_range: r.ageRange,
    profile: r.profile,
    basis: r.basis,
    score: r.score,
    concern: r.concern,
    purchase: r.purchase === null ? '' : r.purchase ? 'yes' : 'no',
    sku_count: r.skuCount,
    basket_idr: r.basketIdr,
    reward: r.reward,
    notes: r.notes,
  }));
}

export async function summary(f: OutcomeFilter) {
  const w = where(f);
  const from = () =>
    db()
      .select({
        n: count(),
        withOutcome: count(outcomes.consultationId),
        purchases: sql<number>`count(*) filter (where ${outcomes.purchase})`.mapWith(Number),
        avgBasket: sql<number>`avg(${outcomes.basketIdr}) filter (where ${outcomes.purchase})`.mapWith(
          Number,
        ),
        avgSku: sql<number>`avg(${outcomes.skuCount}) filter (where ${outcomes.purchase})`.mapWith(Number),
        withPhoto: sql<number>`count(*) filter (where ${results.basis} = 'questionnaire_and_photo')`.mapWith(
          Number,
        ),
      })
      .from(consultations)
      .innerJoin(results, eq(results.consultationId, consultations.id))
      .leftJoin(outcomes, eq(outcomes.consultationId, consultations.id));
  const [totals] = await from().where(w);
  const perProfile = await db()
    .select({ profile: results.finalProfile, n: count() })
    .from(consultations)
    .innerJoin(results, eq(results.consultationId, consultations.id))
    .leftJoin(outcomes, eq(outcomes.consultationId, consultations.id))
    .where(w)
    .groupBy(results.finalProfile);
  const grouped = (col: typeof outcomes.storeName | typeof outcomes.daName) =>
    db()
      .select({
        name: sql<string>`coalesce(${col}, '(belum dicatat)')`,
        n: count(),
        purchases: sql<number>`count(*) filter (where ${outcomes.purchase})`.mapWith(Number),
      })
      .from(consultations)
      .innerJoin(results, eq(results.consultationId, consultations.id))
      .leftJoin(outcomes, eq(outcomes.consultationId, consultations.id))
      .where(w)
      .groupBy(col)
      .orderBy(desc(count()));
  const t = totals ?? { n: 0, withOutcome: 0, purchases: 0, avgBasket: 0, avgSku: 0, withPhoto: 0 };
  return {
    consultations: t.n,
    withOutcome: t.withOutcome,
    purchases: t.purchases,
    conversionRate: t.withOutcome ? t.purchases / t.withOutcome : 0,
    avgBasketIdr: Math.round(t.avgBasket || 0),
    avgSkuCount: Number((t.avgSku || 0).toFixed(2)),
    withPhoto: t.withPhoto,
    perProfile: Object.fromEntries(PROFILES.map((p) => [p, perProfile.find((x) => x.profile === p)?.n ?? 0])),
    perStore: await grouped(outcomes.storeName),
    perDa: await grouped(outcomes.daName),
  };
}

/* ---------- products ---------- */

export const ProductUpdateSchema = z
  .object({ active: z.boolean().optional(), description: z.string().min(1).max(300).optional() })
  .strict();

export async function updateProduct(key: string, b: z.infer<typeof ProductUpdateSchema>) {
  return db().transaction(async (tx) => {
    const set: Partial<typeof products.$inferInsert> = { updatedAt: new Date() };
    if (b.active !== undefined) set.active = b.active;
    if (b.description !== undefined) set.descriptionId = b.description.trim();
    const r = await tx
      .update(products)
      .set(set)
      .where(eq(products.key, key))
      .returning({ key: products.key });
    if (!r[0]) throw Errors.notFound();
    await audit(tx, {
      actor: 'admin',
      action: 'product.update',
      targetType: 'product',
      targetId: key,
      detail: { fields: Object.keys(b) },
    });
    return { ok: true };
  });
}

/* ---------- AI usage ---------- */

export async function aiUsageReport(days = 30) {
  const since = new Date(Date.now() - days * 86400_000);
  const day = sql<string>`to_char(${aiUsage.at} AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD')`;
  const perDay = await db()
    .select({
      day,
      calls: count(),
      inputTokens: sum(aiUsage.inputTokens).mapWith(Number),
      outputTokens: sum(aiUsage.outputTokens).mapWith(Number),
      thinkingTokens: sum(aiUsage.thinkingTokens).mapWith(Number),
      costUsd: sum(aiUsage.estimatedCostUsd).mapWith(Number),
      errors:
        sql<number>`count(*) filter (where ${aiUsage.status} in ('invalid_json','timeout','error'))`.mapWith(
          Number,
        ),
      avgLatencyMs: avg(aiUsage.latencyMs).mapWith(Number),
    })
    .from(aiUsage)
    .where(gte(aiUsage.at, since))
    .groupBy(day)
    .orderBy(desc(day));
  const { month } = jakartaPeriodStarts();
  const [m] = await db()
    .select({ cost: sum(aiUsage.estimatedCostUsd).mapWith(Number), calls: count() })
    .from(aiUsage)
    .where(gte(aiUsage.at, month));
  const perModel = await db()
    .select({
      provider: aiUsage.provider,
      model: aiUsage.model,
      promptVersion: aiUsage.promptVersion,
      calls: count(),
      costUsd: sum(aiUsage.estimatedCostUsd).mapWith(Number),
    })
    .from(aiUsage)
    .where(gte(aiUsage.at, since))
    .groupBy(aiUsage.provider, aiUsage.model, aiUsage.promptVersion);
  return {
    perDay,
    perModel,
    month: { costUsd: m?.cost ?? 0, calls: m?.calls ?? 0 },
    availability: await aiAvailability(),
  };
}

/* ---------- audit ---------- */

export async function auditEntries(limit = 200) {
  return db().select().from(auditLog).orderBy(desc(auditLog.id)).limit(limit);
}
