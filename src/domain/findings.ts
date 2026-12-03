import {
  OBSERVATION_DETAILS,
  REGIONS,
  type Angle,
  type ObservationDetail,
  type ObservationType,
  type RegionKey,
} from './taxonomy';
import type { Box, Observation } from './observation';
import { REGIONS_BY_ANGLE } from './regions';

/**
 * Turns per-angle observations into the numbered callouts used by the photo overlay and the Key Findings
 * cards, the breakdown per category, and the area-by-area table. Callout numbers are shared, so callout 2
 * on a photo is Key Finding 2. Only usable photos and confident observations are shown.
 */

export type DisplayAnalysis = { angle: Angle; usable: boolean; observation: Observation };

export type Finding = {
  n: number;
  /** The angle whose observation is quoted (front preferred). */
  angle: Angle;
  /** Every usable angle in which this region shows this observation; each draws the same numbered callout. */
  angles: Angle[];
  region: RegionKey;
  type: ObservationType;
  severity: number;
  confidence: number;
  note: string;
  /** What was seen inside the category, merged over the angles (D118). */
  details: ObservationDetail[];
  /** Where the finding is visible, per angle (0..1000 boxes on the analysed photo, D085). */
  boxes: Partial<Record<Angle, Box[]>>;
};

export const MAX_KEY_FINDINGS = 8;
/**
 * Findings shown on the photos and in the cards from this confidence on (D102). Lower than the scoring
 * threshold (SCORING_CONFIG.photo.minConfidence, 0.6), which alone decides whether a photo can raise the
 * profile: a subtle but visible spot is worth showing to the customer, not worth changing the result.
 */
export const DISPLAY_MIN_CONFIDENCE = 0.5;
const ANGLE_PREFERENCE: Angle[] = ['front', 'left', 'right'];

type Seen = Omit<Finding, 'n'>;

const sortDetails = (d: Iterable<ObservationDetail>) =>
  [...new Set(d)].sort((a, b) => OBSERVATION_DETAILS.indexOf(a) - OBSERVATION_DETAILS.indexOf(b));

const byImportance = (x: Seen, y: Seen) =>
  y.severity - x.severity ||
  y.confidence - x.confidence ||
  REGIONS.indexOf(x.region) - REGIONS.indexOf(y.region);

/** Every confident finding, one per region and type, strongest first. Not capped. */
export function collectFindings(
  analyses: readonly DisplayAnalysis[],
  minConfidence: number = DISPLAY_MIN_CONFIDENCE,
): Seen[] {
  const best = new Map<string, Seen>();
  for (const a of [...analyses].sort(
    (x, y) => ANGLE_PREFERENCE.indexOf(x.angle) - ANGLE_PREFERENCE.indexOf(y.angle),
  )) {
    if (!a.usable) continue;
    for (const r of a.observation.regions) {
      if (!r.visible || !REGIONS_BY_ANGLE[a.angle].includes(r.region)) continue;
      for (const ob of r.observations) {
        if (ob.type === 'none' || ob.type === 'unclear' || ob.severity < 1 || ob.confidence < minConfidence)
          continue;
        const key = `${r.region}:${ob.type}`;
        const prev = best.get(key);
        const boxes = { ...(prev?.boxes ?? {}), [a.angle]: (ob.boxes ?? []) as Box[] };
        const details = sortDetails([...(prev?.details ?? []), ...(ob.details ?? [])]);
        if (!prev || ob.severity > prev.severity) {
          best.set(key, {
            angle: a.angle,
            angles: [...new Set([...(prev?.angles ?? []), a.angle])],
            region: r.region,
            type: ob.type,
            severity: ob.severity,
            confidence: ob.confidence,
            note: r.note_id,
            details,
            boxes,
          });
        } else {
          if (!prev.angles.includes(a.angle)) prev.angles.push(a.angle);
          prev.boxes = boxes;
          prev.details = details;
        }
      }
    }
  }
  return [...best.values()].sort(byImportance);
}

/**
 * The numbered callouts: at most MAX_KEY_FINDINGS, and every category that was seen gets one before any
 * category gets a second (D119), so a mild finding such as pores is not crowded out by redness on many areas.
 */
export function buildKeyFindings(
  analyses: readonly DisplayAnalysis[],
  minConfidence: number = DISPLAY_MIN_CONFIDENCE,
): Finding[] {
  const all = collectFindings(analyses, minConfidence);
  const types = new Set<ObservationType>();
  const first = all.filter((f) => !types.has(f.type) && types.add(f.type));
  const rest = all.filter((f) => !first.includes(f));
  return [...first, ...rest]
    .slice(0, MAX_KEY_FINDINGS)
    .sort(byImportance)
    .map((f, i) => ({ ...f, n: i + 1 }));
}

export type BreakdownGroup = {
  type: ObservationType;
  /** Strongest severity of the category on any area. */
  severity: number;
  regions: RegionKey[];
  /** What was seen inside the category, each with the areas where it was seen. */
  details: { key: ObservationDetail; regions: RegionKey[] }[];
};

const sortRegions = (r: Iterable<RegionKey>) =>
  [...new Set(r)].sort((a, b) => REGIONS.indexOf(a) - REGIONS.indexOf(b));

/** The categories seen on the face, each explained by its details and areas (D118). Strongest first. */
export function buildBreakdown(
  analyses: readonly DisplayAnalysis[],
  minConfidence: number = DISPLAY_MIN_CONFIDENCE,
): BreakdownGroup[] {
  const all = collectFindings(analyses, minConfidence);
  return [...new Set(all.map((f) => f.type))].map((type) => {
    const mine = all.filter((f) => f.type === type);
    return {
      type,
      severity: Math.max(...mine.map((f) => f.severity)),
      regions: sortRegions(mine.map((f) => f.region)),
      details: sortDetails(mine.flatMap((f) => f.details)).map((key) => ({
        key,
        regions: sortRegions(mine.filter((f) => f.details.includes(key)).map((f) => f.region)),
      })),
    };
  });
}

export type AreaRow = {
  region: RegionKey;
  /** Strongest observation type, 'unclear' when seen but not judged, or null when not seen. */
  type: ObservationType | null;
  severity: number | 'unclear' | null;
  /** Confidence of the chosen observation (0 to 1), null when not judged. */
  confidence: number | null;
  /** The model's descriptive note for the region (already sanitised), empty when not seen. */
  note: string;
  /** Every confident finding of the region, strongest first (D119). */
  items: { type: ObservationType; severity: number; details: ObservationDetail[] }[];
};

/** One row per region with every confident finding; the strongest one gives level, confidence, and note. */
export function buildAreaRows(
  analyses: readonly DisplayAnalysis[],
  minConfidence: number = DISPLAY_MIN_CONFIDENCE,
): AreaRow[] {
  const all = collectFindings(analyses, minConfidence);
  return REGIONS.map((region) => {
    const items = all
      .filter((f) => f.region === region)
      .map((f) => ({ type: f.type, severity: f.severity, details: f.details }));
    let row: AreaRow = { region, type: null, severity: null, confidence: null, note: '', items };
    for (const a of analyses) {
      if (!a.usable || !REGIONS_BY_ANGLE[a.angle].includes(region)) continue;
      const r = a.observation.regions.find((x) => x.region === region);
      if (!r || !r.visible) continue;
      for (const ob of r.observations) {
        if (ob.type === 'unclear' || ob.confidence < minConfidence) {
          if (row.type === null)
            row = { ...row, type: 'unclear', severity: 'unclear', confidence: null, note: r.note_id };
          continue;
        }
        const cur = typeof row.severity === 'number' ? row.severity : -1;
        if (ob.severity > cur || (row.type === 'unclear' && ob.type === 'none'))
          row = { ...row, type: ob.type, severity: ob.severity, confidence: ob.confidence, note: r.note_id };
      }
    }
    return row;
  });
}
