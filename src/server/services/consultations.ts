import { and, desc, eq, isNull } from 'drizzle-orm';
import { computeResult, type ResultPayload } from '@/domain/result';
import { QUESTIONS, QUESTION_COUNT } from '@/domain/questionnaire';
import { generateDeletionCode, normalizeDeletionCode } from '@/domain/deletionCode';
import type { AngleAnalysis } from '@/domain/photoSignal';
import type { Observation } from '@/domain/observation';
import { uuidv7 } from '@/domain/uuid';
import type { AnswersBody, CreateConsultationBody, OfflineConsultationBody, OutcomeBody } from '@/domain/api';
import { db, type Tx } from '../db/client';
import {
  answers,
  consentRecords,
  consentVersions,
  consultations,
  outcomes,
  photoAnalyses,
  results,
} from '../db/schema';
import { hmacHex, nodeRandomBytes } from '../crypto';
import { env, rewardOptions } from '../env';
import { Errors } from '../http/errors';
import type { SessionUser } from '../auth/sessions';
import { activeProductKeys } from './catalog';
import { audit } from '../audit';

export const deletionCodeHash = (code: string) => hmacHex('deletion-code', code);

type Consultation = typeof consultations.$inferSelect;

/** Loads a consultation the user may act on. A DA sees only their own; other ids look like 404. */
export async function loadOwned(
  id: string,
  user: SessionUser,
  q: Tx | ReturnType<typeof db> = db(),
): Promise<Consultation> {
  const rows = await q.select().from(consultations).where(eq(consultations.id, id)).limit(1);
  const c = rows[0];
  if (!c) throw Errors.notFound();
  if (user.role === 'da' && c.daId !== user.id) throw Errors.notFound();
  return c;
}

async function assertConsentVersion(tx: Tx, versionId: string) {
  const v = await tx
    .select({ id: consentVersions.id })
    .from(consentVersions)
    .where(eq(consentVersions.id, versionId))
    .limit(1);
  if (!v[0]) throw Errors.validation('Unknown consent version');
}

/**
 * Creates the consultation and its consent evidence in one transaction. This is the first and only
 * way a consultation row comes into existence, and it requires consent A (schema: a = true).
 */
export async function createConsultation(user: SessionUser, body: CreateConsultationBody, userAgent: string) {
  if (!user.storeId) throw Errors.storeRequired();
  const id = body.id ?? uuidv7();
  return db().transaction(async (tx) => {
    const existing = await tx.select().from(consultations).where(eq(consultations.id, id)).limit(1);
    if (existing[0]) {
      if (existing[0].daId !== user.id) throw Errors.conflict();
      return { id, created: false };
    }
    await assertConsentVersion(tx, body.consent.consentVersionId);
    const now = new Date();
    await tx
      .insert(consultations)
      .values({ id, storeId: user.storeId!, daId: user.id, ageRange: body.ageRange, startedAt: now });
    await tx.insert(consentRecords).values({
      id: uuidv7(),
      consultationId: id,
      consentVersionId: body.consent.consentVersionId,
      consentA: true,
      consentB: body.consent.b,
      givenAt: now,
      bGivenAt: body.consent.b ? now : null,
      storeId: user.storeId,
      daId: user.id,
      userAgentHash: hmacHex('ua', userAgent.slice(0, 512)),
    });
    return { id, created: true };
  });
}

export async function grantPhotoConsent(id: string, user: SessionUser, consentVersionId: string) {
  await loadOwned(id, user);
  const updated = await db()
    .update(consentRecords)
    .set({ consentB: true, bGivenAt: new Date() })
    .where(
      and(
        eq(consentRecords.consultationId, id),
        eq(consentRecords.consentVersionId, consentVersionId),
        isNull(consentRecords.withdrawnAt),
      ),
    )
    .returning({ id: consentRecords.id });
  if (!updated[0]) throw Errors.consentRequired();
  return { ok: true };
}

export async function hasPhotoConsent(id: string): Promise<boolean> {
  const r = await db()
    .select({ b: consentRecords.consentB, w: consentRecords.withdrawnAt })
    .from(consentRecords)
    .where(eq(consentRecords.consultationId, id))
    .limit(1);
  return Boolean(r[0]?.b && !r[0].w);
}

function answerRows(id: string, a: readonly number[], safetyPositive: boolean | null | undefined) {
  const rows: (typeof answers.$inferInsert)[] = QUESTIONS.map((q, i) => ({
    consultationId: id,
    questionKey: q.key,
    optionIndex: a[i]!,
    score: q.kind === 'scored' ? (q.scores[a[i]!] ?? null) : null,
    concern: q.kind === 'concern' ? (q.concerns[a[i]!] ?? null) : null,
  }));
  if (env().SAFETY_QUESTION_ENABLED && typeof safetyPositive === 'boolean') {
    rows.push({
      consultationId: id,
      questionKey: 'safety',
      optionIndex: safetyPositive ? 1 : 0,
      score: null,
      concern: null,
    });
  }
  return rows;
}

export async function saveAnswers(id: string, user: SessionUser, body: AnswersBody) {
  return db().transaction(async (tx) => {
    await loadOwned(id, user, tx);
    await tx.delete(answers).where(eq(answers.consultationId, id));
    await tx.insert(answers).values(answerRows(id, body.answers, body.safetyPositive));
    await tx.update(consultations).set({ status: 'answered' }).where(eq(consultations.id, id));
    return { ok: true };
  });
}

async function loadAnswers(tx: Tx, id: string): Promise<{ indexes: number[]; safety: boolean | null }> {
  const rows = await tx.select().from(answers).where(eq(answers.consultationId, id));
  const byKey = new Map(rows.map((r) => [r.questionKey, r.optionIndex]));
  const indexes = QUESTIONS.map((q) => byKey.get(q.key));
  if (indexes.some((x) => x === undefined) || indexes.length !== QUESTION_COUNT)
    throw Errors.conflict('Answers are incomplete');
  const s = byKey.get('safety');
  return { indexes: indexes as number[], safety: s === undefined ? null : s === 1 };
}

/** Latest stored analysis per angle. */
async function loadAnalyses(tx: Tx, id: string): Promise<AngleAnalysis[]> {
  const rows = await tx
    .select()
    .from(photoAnalyses)
    .where(eq(photoAnalyses.consultationId, id))
    .orderBy(desc(photoAnalyses.createdAt));
  const latest = new Map<string, AngleAnalysis>();
  for (const r of rows) {
    if (latest.has(r.angle)) continue;
    latest.set(r.angle, {
      angle: r.angle as AngleAnalysis['angle'],
      clientQualityPassed: r.clientQualityPassed,
      observation: r.observation as Observation,
    });
  }
  return [...latest.values()];
}

function resultRow(id: string, r: ResultPayload): typeof results.$inferInsert {
  return {
    consultationId: id,
    questionnaireScore: r.questionnaireScore,
    questionnaireProfile: r.questionnaireProfile,
    photoSignal: r.photo,
    finalProfile: r.finalProfile,
    basis: r.basis,
    concern: r.concern,
    finding: r.photo.finding,
    variant: r.recommendation.variant,
    recommendedSkus: r.recommendation.keys,
    doctorSuggested: r.doctorSuggested,
    scoringVersion: r.scoringVersion,
  };
}

/**
 * Computes the authoritative result from stored answers and analyses (never from client input),
 * stores it, and issues a fresh deletion code (only its keyed hash is stored).
 */
export async function finalizeResult(id: string, user: SessionUser) {
  const active = await activeProductKeys();
  return db().transaction(async (tx) => {
    await loadOwned(id, user, tx);
    const { indexes, safety } = await loadAnswers(tx, id);
    const analyses = await loadAnalyses(tx, id);
    const result = computeResult({
      answers: indexes,
      safetyPositive: safety,
      analyses,
      activeProducts: active,
    });
    const row = resultRow(id, result);
    await tx
      .insert(results)
      .values(row)
      .onConflictDoUpdate({ target: results.consultationId, set: { ...row, createdAt: new Date() } });
    const code = generateDeletionCode(nodeRandomBytes);
    await tx
      .update(consultations)
      .set({
        status: 'completed',
        finishedAt: new Date(),
        scoringVersion: result.scoringVersion,
        deletionCodeHash: deletionCodeHash(code),
      })
      .where(eq(consultations.id, id));
    return { result, deletionCode: code };
  });
}

/** Stores a questionnaire-only consultation that was completed offline; the server recomputes the result. */
export async function syncOfflineConsultation(user: SessionUser, b: OfflineConsultationBody) {
  if (!user.storeId) throw Errors.storeRequired();
  const code = normalizeDeletionCode(b.deletionCode);
  if (!code) throw Errors.validation('Invalid deletion code');
  const active = await activeProductKeys();
  return db().transaction(async (tx) => {
    const existing = await tx
      .select({ daId: consultations.daId })
      .from(consultations)
      .where(eq(consultations.id, b.id))
      .limit(1);
    if (existing[0]) {
      if (existing[0].daId !== user.id) throw Errors.conflict();
      const done = await tx
        .select({ id: results.consultationId })
        .from(results)
        .where(eq(results.consultationId, b.id))
        .limit(1);
      if (done[0]) return { id: b.id, created: false };
      // Created online, then the network dropped before the result. The customer saw a questionnaire-only
      // result computed on the device, so the stored result is computed the same way (no photo), with the
      // deletion code the customer already received.
      await tx.delete(answers).where(eq(answers.consultationId, b.id));
      await tx.insert(answers).values(answerRows(b.id, b.answers, b.safetyPositive));
      const r = computeResult({
        answers: b.answers,
        safetyPositive: b.safetyPositive,
        analyses: [],
        activeProducts: active,
      });
      await tx.insert(results).values(resultRow(b.id, r));
      await tx
        .update(consultations)
        .set({
          status: 'completed',
          finishedAt: new Date(),
          scoringVersion: r.scoringVersion,
          deletionCodeHash: deletionCodeHash(code),
        })
        .where(eq(consultations.id, b.id));
      return { id: b.id, created: false };
    }
    await assertConsentVersion(tx, b.consent.consentVersionId);
    const now = Date.now();
    const clamp = (iso: string) => {
      const t = Date.parse(iso);
      return t > now + 10 * 60_000 || t < now - 7 * 86400_000 ? new Date(now) : new Date(t);
    };
    const startedAt = clamp(b.startedAt);
    const finishedAt = clamp(b.finishedAt);
    const result = computeResult({
      answers: b.answers,
      safetyPositive: b.safetyPositive,
      analyses: [],
      activeProducts: active,
    });
    await tx.insert(consultations).values({
      id: b.id,
      storeId: user.storeId!,
      daId: user.id,
      ageRange: b.ageRange,
      status: 'completed',
      offline: true,
      startedAt,
      finishedAt,
      scoringVersion: result.scoringVersion,
      deletionCodeHash: deletionCodeHash(code),
    });
    await tx.insert(consentRecords).values({
      id: uuidv7(),
      consultationId: b.id,
      consentVersionId: b.consent.consentVersionId,
      consentA: true,
      consentB: false,
      givenAt: startedAt,
      storeId: user.storeId,
      daId: user.id,
    });
    await tx.insert(answers).values(answerRows(b.id, b.answers, b.safetyPositive));
    await tx.insert(results).values(resultRow(b.id, result));
    return { id: b.id, created: true };
  });
}

/** Idempotent outcome: the same Idempotency-Key replays; a different key for the same consultation is a conflict. */
export async function recordOutcome(
  id: string,
  user: SessionUser,
  body: OutcomeBody,
  idempotencyKey: string,
) {
  if (!rewardOptions().includes(body.reward)) throw Errors.validation('Unknown reward option');
  return db().transaction(async (tx) => {
    await loadOwned(id, user, tx);
    const res = await tx
      .select({ id: results.consultationId })
      .from(results)
      .where(eq(results.consultationId, id))
      .limit(1);
    if (!res[0]) throw Errors.conflict('Result not finalised');
    const prev = await tx.select().from(outcomes).where(eq(outcomes.consultationId, id)).limit(1);
    if (prev[0]) {
      if (prev[0].idempotencyKey === idempotencyKey) return { ok: true, replayed: true };
      throw Errors.conflict('Outcome already recorded');
    }
    const byKey = await tx
      .select({ c: outcomes.consultationId })
      .from(outcomes)
      .where(eq(outcomes.idempotencyKey, idempotencyKey))
      .limit(1);
    if (byKey[0]) throw Errors.conflict('Idempotency key reused');
    await tx.insert(outcomes).values({
      consultationId: id,
      purchase: body.purchase,
      skuCount: body.purchase ? body.skuCount : 0,
      basketIdr: body.purchase ? body.basketIdr : 0,
      reward: body.reward,
      notes: body.notes.trim(),
      recordedBy: user.id,
      idempotencyKey,
    });
    return { ok: true, replayed: false };
  });
}

/**
 * Erasure (prompt 10.5): removes the consultation, answers, analyses, result, and outcome (cascade),
 * and marks the consent record withdrawn. The consent row stays in minimal form for accountability.
 */
export async function deleteConsultation(actor: SessionUser, ref: { id?: string; code?: string }) {
  return db().transaction(async (tx) => {
    let target: { id: string } | undefined;
    if (ref.id) {
      target = (
        await tx
          .select({ id: consultations.id })
          .from(consultations)
          .where(eq(consultations.id, ref.id))
          .limit(1)
      )[0];
    } else if (ref.code) {
      const code = normalizeDeletionCode(ref.code);
      if (!code) throw Errors.validation('Invalid deletion code');
      target = (
        await tx
          .select({ id: consultations.id })
          .from(consultations)
          .where(eq(consultations.deletionCodeHash, deletionCodeHash(code)))
          .limit(1)
      )[0];
    }
    if (!target) throw Errors.notFound();
    await tx.delete(consultations).where(eq(consultations.id, target.id));
    await tx
      .update(consentRecords)
      .set({ withdrawnAt: new Date() })
      .where(eq(consentRecords.consultationId, target.id));
    await audit(tx, {
      actorId: actor.id,
      action: 'consultation.delete',
      targetType: 'consultation',
      targetId: target.id,
      detail: { by: ref.id ? 'id' : 'code' },
    });
    return { deleted: true, id: target.id };
  });
}
