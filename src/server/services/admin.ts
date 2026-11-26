import { and, avg, count, desc, eq, gte, inArray, lt, sql, sum, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { PROFILES } from '@/domain/questionnaire';
import type { ExportRow } from '@/domain/csv';
import { uuidv7 } from '@/domain/uuid';
import { db } from '../db/client';
import {
  aiUsage,
  auditLog,
  consultations,
  outcomes,
  products,
  results,
  stores,
  userStores,
  users,
} from '../db/schema';
import { audit } from '../audit';
import { Errors } from '../http/errors';
import { hashPassword, MIN_PASSWORD_LENGTH } from '../auth/passwords';
import { aiAvailability, jakartaPeriodStarts } from './photo';

const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const OutcomeFilterSchema = z
  .object({
    from: dateStr.optional(),
    to: dateStr.optional(),
    storeId: z.uuid().optional(),
    daId: z.uuid().optional(),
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
  if (f.storeId) conds.push(eq(consultations.storeId, f.storeId));
  if (f.daId) conds.push(eq(consultations.daId, f.daId));
  if (f.profile) conds.push(eq(results.finalProfile, f.profile));
  return conds.length ? and(...conds) : undefined;
}

function baseQuery() {
  return db()
    .select({
      id: consultations.id,
      startedAt: consultations.startedAt,
      storeName: stores.name,
      daName: users.username,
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
    .innerJoin(stores, eq(stores.id, consultations.storeId))
    .innerJoin(users, eq(users.id, consultations.daId))
    .leftJoin(outcomes, eq(outcomes.consultationId, consultations.id));
}

export async function listOutcomes(f: OutcomeFilter) {
  const w = where(f);
  const [total] = await db()
    .select({ n: count() })
    .from(consultations)
    .innerJoin(results, eq(results.consultationId, consultations.id))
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
  const base = () =>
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
  const [totals] = await base().where(w);
  const perProfile = await db()
    .select({ profile: results.finalProfile, n: count() })
    .from(consultations)
    .innerJoin(results, eq(results.consultationId, consultations.id))
    .where(w)
    .groupBy(results.finalProfile);
  const perStore = await db()
    .select({
      name: stores.name,
      n: count(),
      purchases: sql<number>`count(*) filter (where ${outcomes.purchase})`.mapWith(Number),
    })
    .from(consultations)
    .innerJoin(results, eq(results.consultationId, consultations.id))
    .innerJoin(stores, eq(stores.id, consultations.storeId))
    .leftJoin(outcomes, eq(outcomes.consultationId, consultations.id))
    .where(w)
    .groupBy(stores.name)
    .orderBy(desc(count()));
  const perDa = await db()
    .select({
      name: users.username,
      n: count(),
      purchases: sql<number>`count(*) filter (where ${outcomes.purchase})`.mapWith(Number),
    })
    .from(consultations)
    .innerJoin(results, eq(results.consultationId, consultations.id))
    .innerJoin(users, eq(users.id, consultations.daId))
    .leftJoin(outcomes, eq(outcomes.consultationId, consultations.id))
    .where(w)
    .groupBy(users.username)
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
    perStore,
    perDa,
  };
}

/* ---------- users ---------- */

export const CreateUserSchema = z
  .object({
    username: z
      .string()
      .min(3)
      .max(64)
      .regex(/^[a-zA-Z0-9._-]+$/),
    displayName: z.string().min(1).max(80),
    role: z.enum(['admin', 'da']),
    password: z.string().min(MIN_PASSWORD_LENGTH).max(200),
    storeIds: z.array(z.uuid()).max(500).default([]),
  })
  .strict();

export const UpdateUserSchema = z
  .object({
    displayName: z.string().min(1).max(80).optional(),
    role: z.enum(['admin', 'da']).optional(),
    active: z.boolean().optional(),
    password: z.string().min(MIN_PASSWORD_LENGTH).max(200).optional(),
    storeIds: z.array(z.uuid()).max(500).optional(),
  })
  .strict();

export async function listUsers() {
  const us = await db()
    .select({
      id: users.id,
      username: users.username,
      displayName: users.displayName,
      role: users.role,
      active: users.active,
      lastLoginAt: users.lastLoginAt,
    })
    .from(users)
    .orderBy(users.username);
  const links = await db().select().from(userStores);
  return us.map((u) => ({ ...u, storeIds: links.filter((l) => l.userId === u.id).map((l) => l.storeId) }));
}

export async function createUser(actorId: string, b: z.infer<typeof CreateUserSchema>) {
  const passwordHash = await hashPassword(b.password);
  return db().transaction(async (tx) => {
    const dup = await tx
      .select({ id: users.id })
      .from(users)
      .where(sql`lower(${users.username}) = ${b.username.toLowerCase()}`);
    if (dup[0]) throw Errors.conflict('Username exists');
    const id = uuidv7();
    await tx
      .insert(users)
      .values({ id, username: b.username, displayName: b.displayName, role: b.role, passwordHash });
    if (b.storeIds.length)
      await tx.insert(userStores).values(b.storeIds.map((storeId) => ({ userId: id, storeId })));
    await audit(tx, {
      actorId,
      action: 'user.create',
      targetType: 'user',
      targetId: id,
      detail: { role: b.role, stores: b.storeIds.length },
    });
    return { id };
  });
}

export async function updateUser(actorId: string, id: string, b: z.infer<typeof UpdateUserSchema>) {
  const passwordHash = b.password ? await hashPassword(b.password) : undefined;
  return db().transaction(async (tx) => {
    const found = await tx.select({ id: users.id }).from(users).where(eq(users.id, id));
    if (!found[0]) throw Errors.notFound();
    if (id === actorId && (b.active === false || b.role === 'da'))
      throw Errors.validation('Cannot demote or deactivate yourself');
    const set: Partial<typeof users.$inferInsert> = {};
    if (b.displayName !== undefined) set.displayName = b.displayName;
    if (b.role !== undefined) set.role = b.role;
    if (b.active !== undefined) set.active = b.active;
    if (passwordHash) set.passwordHash = passwordHash;
    if (Object.keys(set).length) await tx.update(users).set(set).where(eq(users.id, id));
    if (b.storeIds) {
      await tx.delete(userStores).where(eq(userStores.userId, id));
      if (b.storeIds.length)
        await tx.insert(userStores).values(b.storeIds.map((storeId) => ({ userId: id, storeId })));
    }
    await audit(tx, {
      actorId,
      action: 'user.update',
      targetType: 'user',
      targetId: id,
      detail: { fields: Object.keys(b).filter((k) => k !== 'password'), passwordReset: Boolean(b.password) },
    });
    return { ok: true };
  });
}

/* ---------- stores ---------- */

export const StoreSchema = z
  .object({
    name: z.string().min(2).max(120),
    guardianName: z.string().min(2).max(120),
    city: z.string().max(80).default(''),
    active: z.boolean().default(true),
  })
  .strict();

export async function listStores() {
  return db().select().from(stores).orderBy(stores.name);
}

export async function upsertStore(actorId: string, id: string | null, b: z.infer<typeof StoreSchema>) {
  return db().transaction(async (tx) => {
    const dup = await tx
      .select({ id: stores.id })
      .from(stores)
      .where(sql`lower(${stores.name}) = ${b.name.toLowerCase()}`);
    if (dup[0] && dup[0].id !== id) throw Errors.conflict('Store name exists');
    if (id) {
      const r = await tx.update(stores).set(b).where(eq(stores.id, id)).returning({ id: stores.id });
      if (!r[0]) throw Errors.notFound();
    } else {
      id = uuidv7();
      await tx.insert(stores).values({ id, ...b });
    }
    await audit(tx, { actorId, action: 'store.upsert', targetType: 'store', targetId: id });
    return { id };
  });
}

/* ---------- products ---------- */

export const ProductUpdateSchema = z
  .object({ active: z.boolean().optional(), description: z.string().min(1).max(300).optional() })
  .strict();

export async function updateProduct(actorId: string, key: string, b: z.infer<typeof ProductUpdateSchema>) {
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
      actorId,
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
  const rows = await db()
    .select({
      id: auditLog.id,
      at: auditLog.at,
      action: auditLog.action,
      targetType: auditLog.targetType,
      targetId: auditLog.targetId,
      detail: auditLog.detail,
      actor: users.username,
    })
    .from(auditLog)
    .leftJoin(users, eq(users.id, auditLog.actorId))
    .orderBy(desc(auditLog.id))
    .limit(limit);
  return rows;
}

export async function daOptions() {
  return db()
    .select({ id: users.id, name: users.username })
    .from(users)
    .where(inArray(users.role, ['da', 'admin']))
    .orderBy(users.username);
}
