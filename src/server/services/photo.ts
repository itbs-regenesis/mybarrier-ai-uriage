import { and, count, eq, gte, lt, sql, sum } from 'drizzle-orm';
import type { Angle } from '@/domain/observation';
import { uuidv7 } from '@/domain/uuid';
import { db } from '../db/client';
import { aiUsage, consultations, photoAnalyses } from '../db/schema';
import { env } from '../env';
import { Errors } from '../http/errors';
import { logger } from '../logger';
import type { SessionUser } from '../auth/sessions';
import { provider } from '../ai';
import { estimateCostUsd, runAnalysis } from '../ai/pipeline';
import type { MockScenario } from '../ai/provider';
import { getSettings } from './settings';
import { hasPhotoConsent, loadOwned } from './consultations';

export const MAX_IMAGE_BYTES = 3 * 1024 * 1024;

/** JPEG magic bytes. The client always re-encodes to JPEG, which also strips EXIF and location. */
export function isJpeg(buf: Buffer): boolean {
  return buf.length > 4 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
}

/** Start of the current day and month in Asia/Jakarta (UTC+7, no daylight saving). */
export function jakartaPeriodStarts(now = new Date()): { day: Date; month: Date } {
  const offset = 7 * 3600_000;
  const local = new Date(now.getTime() + offset);
  const day = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) - offset);
  const month = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), 1) - offset);
  return { day, month };
}

export type AiAvailability = { available: boolean; reason: 'ok' | 'disabled' | 'daily_cap' | 'budget' };

/** Kill switch, daily call cap, and monthly budget soft stop (prompt section 9). */
export async function aiAvailability(now = new Date()): Promise<AiAvailability> {
  const e = env();
  const s = await getSettings();
  if (!s.aiEnabled) return { available: false, reason: 'disabled' };
  const { day, month } = jakartaPeriodStarts(now);
  const cap =
    s.aiDailyCallCap === null ? e.AI_DAILY_CALL_CAP : Math.min(s.aiDailyCallCap, e.AI_DAILY_CALL_CAP);
  const budget =
    s.aiMonthlyBudgetUsd === null
      ? e.AI_MONTHLY_BUDGET_USD
      : Math.min(s.aiMonthlyBudgetUsd, e.AI_MONTHLY_BUDGET_USD);
  const [calls] = await db().select({ n: count() }).from(aiUsage).where(gte(aiUsage.at, day));
  if ((calls?.n ?? 0) >= cap) return { available: false, reason: 'daily_cap' };
  const [spent] = await db()
    .select({ s: sum(aiUsage.estimatedCostUsd) })
    .from(aiUsage)
    .where(and(gte(aiUsage.at, month), lt(aiUsage.at, now)));
  if (Number(spent?.s ?? 0) >= budget) return { available: false, reason: 'budget' };
  return { available: true, reason: 'ok' };
}

export type AnalyzeRequest = {
  consultationId: string;
  angle: Angle;
  clientQualityPassed: boolean;
  image: Buffer;
  mimeType: string;
  mockScenario?: MockScenario;
};

/**
 * Analyses one photo. The image lives only in this function's memory: it is never written to disk,
 * logs, or the database, and is released when the call returns. Only the validated observation is stored.
 */
export async function analyzePhoto(user: SessionUser, req: AnalyzeRequest) {
  const c = await loadOwned(req.consultationId, user);
  if (!(await hasPhotoConsent(c.id))) throw Errors.photoConsentRequired();
  if (req.mimeType !== 'image/jpeg' || !isJpeg(req.image)) throw Errors.unsupportedMedia();
  if (req.image.length > MAX_IMAGE_BYTES) throw Errors.tooLarge();
  const avail = await aiAvailability();
  if (!avail.available) throw Errors.aiUnavailable();

  // Atomic per-consultation attempt cap (3 angles plus 3 retries by default).
  const bumped = await db()
    .update(consultations)
    .set({ photoAttempts: sql`${consultations.photoAttempts} + 1` })
    .where(
      and(
        eq(consultations.id, c.id),
        lt(consultations.photoAttempts, env().AI_MAX_ATTEMPTS_PER_CONSULTATION),
      ),
    )
    .returning({ n: consultations.photoAttempts });
  if (!bumped[0]) throw Errors.photoLimit();

  const p = provider();
  const e = env();
  const out = await runAnalysis(
    p,
    {
      image: req.image,
      mimeType: 'image/jpeg',
      angle: req.angle,
      mockScenario: p.name === 'mock' ? req.mockScenario : undefined,
    },
    { deadlineMs: e.AI_TIMEOUT_MS },
  );

  const prices = {
    inputPerMTok: e.AI_PRICE_INPUT_PER_MTOK_USD,
    outputPerMTok: e.AI_PRICE_OUTPUT_PER_MTOK_USD,
  };
  for (const a of out.attempts) {
    await db()
      .insert(aiUsage)
      .values({
        id: uuidv7(),
        consultationId: c.id,
        angle: req.angle,
        provider: p.name,
        model: p.model,
        promptVersion: p.promptVersion,
        inputTokens: a.usage.inputTokens,
        outputTokens: a.usage.outputTokens,
        thinkingTokens: a.usage.thinkingTokens,
        latencyMs: a.latencyMs,
        status:
          out.report && out.report.terms.length > 0 && a === out.attempts.at(-1) && a.status === 'ok'
            ? 'blocked'
            : a.status,
        estimatedCostUsd: estimateCostUsd(a.usage, prices).toFixed(6),
      });
  }
  logger.info(
    {
      event: 'ai.analyze',
      provider: p.name,
      model: p.model,
      angle: req.angle,
      status: out.status,
      attempts: out.attempts.length,
      ms: out.attempts.reduce((s, a) => s + a.latencyMs, 0),
    },
    'photo analysed',
  );

  if (!out.observation) throw Errors.aiFailed();
  const usable = out.observation.photo_quality.usable && req.clientQualityPassed;
  const analysisId = uuidv7();
  await db().insert(photoAnalyses).values({
    id: analysisId,
    consultationId: c.id,
    angle: req.angle,
    observation: out.observation,
    provider: p.name,
    model: p.model,
    promptVersion: p.promptVersion,
    qualityUsable: usable,
    clientQualityPassed: req.clientQualityPassed,
    sanitizeReport: out.report,
  });
  return { analysisId, angle: req.angle, observation: out.observation, usable };
}
