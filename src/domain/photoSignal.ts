import { SCORING_CONFIG, type ScoringConfig } from './config';
import type { Angle, Observation, ObservationType, RegionKey } from './observation';

export type AngleAnalysis = {
  angle: Angle;
  /** The client-side quality gate (MediaPipe checks) passed for this capture. */
  clientQualityPassed: boolean;
  /** Validated observation, or null when the AI call failed. */
  observation: Observation | null;
};

/** Prototype single photo finding (docs/REFERENCE_EXTRACT.md 4.3). */
export type PhotoFinding = 'flakes' | 'redness' | 'none' | 'unclear';

export type PhotoSignalReason = 'no_photo' | 'front_missing' | 'front_unusable' | 'low_confidence' | 'ok';

export type RegionSeverity = {
  region: RegionKey;
  type: ObservationType;
  severity: number;
  confidence: number;
};

export type PhotoSignal = {
  /** At least one photo analysis exists. */
  available: boolean;
  /** The photo is allowed to influence the result. */
  used: boolean;
  reason: PhotoSignalReason;
  anglesUsed: Angle[];
  /** Lowest of the front photo quality and overall confidence. */
  confidence: number;
  /** Strongest confident barrier-related finding per region and type, across usable angles. */
  barrierFindings: RegionSeverity[];
  maxBarrierSeverity: number;
  regionsAtRaiseSeverity: number;
  raise: boolean;
  finding: PhotoFinding | null;
  doctorSuggested: boolean;
};

function angleUsable(a: AngleAnalysis, cfg: ScoringConfig): boolean {
  const o = a.observation;
  return (
    a.clientQualityPassed &&
    o !== null &&
    o.photo_quality.usable &&
    o.photo_quality.confidence >= cfg.photo.minConfidence &&
    o.overall.confidence >= cfg.photo.minConfidence
  );
}

const EMPTY: Omit<PhotoSignal, 'available' | 'reason' | 'finding'> = {
  used: false,
  anglesUsed: [],
  confidence: 0,
  barrierFindings: [],
  maxBarrierSeverity: 0,
  regionsAtRaiseSeverity: 0,
  raise: false,
  doctorSuggested: false,
};

/**
 * Aggregates per-angle observations into one signal. Conservative by construction:
 * no usable front photo means the photo is ignored entirely.
 */
export function computePhotoSignal(
  analyses: readonly AngleAnalysis[],
  cfg: ScoringConfig = SCORING_CONFIG,
): PhotoSignal {
  if (analyses.length === 0) return { ...EMPTY, available: false, reason: 'no_photo', finding: null };
  const front = analyses.find((a) => a.angle === 'front');
  if (!front || !front.observation) {
    return { ...EMPTY, available: true, reason: 'front_missing', finding: 'unclear' };
  }
  const fo = front.observation;
  const frontConfidence = Math.min(fo.photo_quality.confidence, fo.overall.confidence);
  if (!front.clientQualityPassed || !fo.photo_quality.usable) {
    return {
      ...EMPTY,
      available: true,
      reason: 'front_unusable',
      confidence: frontConfidence,
      finding: 'unclear',
    };
  }
  if (!angleUsable(front, cfg)) {
    return {
      ...EMPTY,
      available: true,
      reason: 'low_confidence',
      confidence: frontConfidence,
      finding: 'unclear',
    };
  }

  const usable = analyses.filter((a) => angleUsable(a, cfg));
  const barrierTypes: readonly ObservationType[] = cfg.photo.barrierTypes;
  const best = new Map<string, RegionSeverity>();
  for (const a of usable) {
    for (const r of a.observation!.regions) {
      if (!r.visible) continue;
      for (const ob of r.observations) {
        if (!barrierTypes.includes(ob.type) || ob.severity < 1 || ob.confidence < cfg.photo.minConfidence)
          continue;
        const key = `${r.region}:${ob.type}`;
        const prev = best.get(key);
        if (
          !prev ||
          ob.severity > prev.severity ||
          (ob.severity === prev.severity && ob.confidence > prev.confidence)
        ) {
          best.set(key, {
            region: r.region,
            type: ob.type,
            severity: ob.severity,
            confidence: ob.confidence,
          });
        }
      }
    }
  }
  const barrierFindings = [...best.values()].sort(
    (x, y) => y.severity - x.severity || x.region.localeCompare(y.region),
  );
  const maxBarrierSeverity = barrierFindings.reduce((m, f) => Math.max(m, f.severity), 0);
  const regionsAtRaiseSeverity = new Set(
    barrierFindings.filter((f) => f.severity >= cfg.photo.raiseMinSeverity).map((f) => f.region),
  ).size;
  const raise =
    regionsAtRaiseSeverity >= cfg.photo.raiseMinRegions ||
    maxBarrierSeverity >= cfg.photo.raiseSingleSeverity;

  return {
    available: true,
    used: true,
    reason: 'ok',
    anglesUsed: usable.map((a) => a.angle),
    confidence: frontConfidence,
    barrierFindings,
    maxBarrierSeverity,
    regionsAtRaiseSeverity,
    raise,
    finding: deriveFinding(barrierFindings, cfg),
    doctorSuggested: barrierFindings.some(
      (f) => (f.type === 'redness' || f.type === 'flaking') && f.severity >= cfg.photo.doctorSeverity,
    ),
  };
}

/** Maps observations to the prototype's single finding (DECISIONS.md D029). */
export function deriveFinding(
  findings: readonly RegionSeverity[],
  cfg: ScoringConfig = SCORING_CONFIG,
): PhotoFinding {
  const stat = (type: ObservationType) => {
    const fs = findings.filter((f) => f.type === type);
    return {
      max: fs.reduce((m, f) => Math.max(m, f.severity), 0),
      sum: fs.reduce((s, f) => s + f.severity, 0),
    };
  };
  const red = stat('redness');
  const flk = stat('flaking');
  const redOk = red.max >= cfg.photo.findingMinSeverity;
  const flkOk = flk.max >= cfg.photo.findingMinSeverity;
  if (!redOk && !flkOk) return 'none';
  if (redOk && !flkOk) return 'redness';
  if (flkOk && !redOk) return 'flakes';
  if (red.max !== flk.max) return red.max > flk.max ? 'redness' : 'flakes';
  if (red.sum !== flk.sum) return red.sum > flk.sum ? 'redness' : 'flakes';
  return 'redness';
}
