import { sanitizeObservation, type SanitizeReport } from '@/domain/blocklist';
import {
  ObservationSchema,
  REGIONS,
  repairModelJson,
  type Angle,
  type Observation,
} from '@/domain/observation';
import { cleanBoxes } from '@/domain/spots';
import {
  TransientProviderError,
  type AnalyzeInput,
  type SkinVisionProvider,
  type TokenUsage,
} from './provider';

/**
 * Provider-independent analysis pipeline: call, validate, sanitise, retry once on invalid JSON or a
 * transient error, never retry a quality failure, and stop at a hard deadline.
 */

export type ValidationOutcome =
  | { ok: true; observation: Observation; report: SanitizeReport }
  | { ok: false; reason: 'invalid_json' | 'schema' };

/** Parses and validates model text, completes missing regions as not visible, and sanitises the text fields. */
export function validateModelOutput(raw: string): ValidationOutcome {
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return { ok: false, reason: 'invalid_json' };
  }
  const parsed = ObservationSchema.safeParse(repairModelJson(json));
  if (!parsed.success) return { ok: false, reason: 'schema' };
  const o = parsed.data;
  const seen = new Set<string>();
  const regions = o.regions.filter((r) => (seen.has(r.region) ? false : (seen.add(r.region), true)));
  for (const region of REGIONS) {
    if (!seen.has(region)) regions.push({ region, visible: false, observations: [], note_id: '' });
  }
  // Severity 0 means "nothing visible": keep only none or unclear at 0, drop contradictory entries.
  for (const r of regions) {
    r.observations = r.observations
      .filter((ob) => ob.severity > 0 || ob.type === 'none' || ob.type === 'unclear')
      // Locations: plausible boxes only (D085).
      .map((ob) => ({ ...ob, boxes: cleanBoxes(ob.boxes, ob.type) }));
    if (!r.visible) r.observations = [];
  }
  const { observation, report } = sanitizeObservation({ ...o, regions });
  return { ok: true, observation, report };
}

export type AiStatus = 'ok' | 'invalid_json' | 'timeout' | 'error' | 'unusable' | 'blocked';

export type AttemptLog = { status: AiStatus; usage: TokenUsage; latencyMs: number };

export type PipelineResult = {
  status: AiStatus;
  observation: Observation | null;
  report: SanitizeReport | null;
  attempts: AttemptLog[];
};

export async function runAnalysis(
  provider: SkinVisionProvider,
  input: Omit<AnalyzeInput, 'signal'> & { angle: Angle },
  opts: { deadlineMs: number; minRetryBudgetMs?: number; retryDelayMs?: number; now?: () => number },
): Promise<PipelineResult> {
  const now = opts.now ?? Date.now;
  const start = now();
  const attempts: AttemptLog[] = [];
  const zero: TokenUsage = { inputTokens: 0, outputTokens: 0, thinkingTokens: 0 };
  const minRetryBudget = opts.minRetryBudgetMs ?? 4000;
  let backoff = false;
  for (let attempt = 0; attempt < 2; attempt++) {
    if (backoff) {
      // A rate limit (429) or server error at the provider: wait briefly before the one retry, without
      // eating into the time the retry itself needs (D094).
      const room = opts.deadlineMs - (now() - start) - minRetryBudget;
      const wait = Math.min(opts.retryDelayMs ?? 1500, room);
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    }
    const remaining = opts.deadlineMs - (now() - start);
    if (attempt > 0 && remaining < minRetryBudget) break;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), Math.max(1, remaining));
    const t0 = now();
    try {
      const res = await provider.analyze({ ...input, signal: controller.signal });
      const v = validateModelOutput(res.rawText);
      if (!v.ok) {
        attempts.push({ status: 'invalid_json', usage: res.usage, latencyMs: now() - t0 });
        continue;
      }
      const status: AiStatus = v.observation.photo_quality.usable ? 'ok' : 'unusable';
      attempts.push({ status, usage: res.usage, latencyMs: now() - t0 });
      return { status, observation: v.observation, report: v.report, attempts };
    } catch (err) {
      const aborted = controller.signal.aborted;
      attempts.push({ status: aborted ? 'timeout' : 'error', usage: zero, latencyMs: now() - t0 });
      if (aborted) break;
      if (!(err instanceof TransientProviderError)) break;
      backoff = true;
    } finally {
      clearTimeout(timer);
    }
  }
  const last = attempts[attempts.length - 1];
  return { status: last?.status ?? 'error', observation: null, report: null, attempts };
}

export function estimateCostUsd(
  u: TokenUsage,
  prices: { inputPerMTok: number; outputPerMTok: number },
): number {
  // Thinking tokens are billed as output (pricing page: "Output price (including thinking tokens)").
  return (
    (u.inputTokens * prices.inputPerMTok + (u.outputTokens + u.thinkingTokens) * prices.outputPerMTok) /
    1_000_000
  );
}
