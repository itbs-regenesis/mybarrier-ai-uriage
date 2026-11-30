import { REGIONS, type Angle, type ObservationType, type RegionKey } from './taxonomy';
import type { Box, Observation } from './observation';
import { REGIONS_BY_ANGLE } from './regions';

/**
 * Turns per-angle observations into the numbered callouts used by the photo overlay and the
 * Key Findings cards, and into the area-by-area table. Numbers are shared, so callout 2 on a photo
 * is Key Finding 2. Only usable photos and confident observations are shown.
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
  /** Where the finding is visible, per angle (0..1000 boxes on the analysed photo, D085). */
  boxes: Partial<Record<Angle, Box[]>>;
};

export const MAX_KEY_FINDINGS = 6;
/**
 * Findings shown on the photos and in the cards from this confidence on (D102). Lower than the scoring
 * threshold (SCORING_CONFIG.photo.minConfidence, 0.6), which alone decides whether a photo can raise the
 * profile: a subtle but visible spot is worth showing to the customer, not worth changing the result.
 */
export const DISPLAY_MIN_CONFIDENCE = 0.5;
const ANGLE_PREFERENCE: Angle[] = ['front', 'left', 'right'];

export function buildKeyFindings(
  analyses: readonly DisplayAnalysis[],
  minConfidence: number = DISPLAY_MIN_CONFIDENCE,
): Finding[] {
  const best = new Map<string, Omit<Finding, 'n'>>();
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
        if (!prev || ob.severity > prev.severity) {
          best.set(key, {
            angle: a.angle,
            angles: [...(prev?.angles ?? []), a.angle],
            region: r.region,
            type: ob.type,
            severity: ob.severity,
            confidence: ob.confidence,
            note: r.note_id,
            boxes,
          });
        } else {
          if (!prev.angles.includes(a.angle)) prev.angles.push(a.angle);
          prev.boxes = boxes;
        }
      }
    }
  }
  return [...best.values()]
    .sort(
      (x, y) =>
        y.severity - x.severity ||
        y.confidence - x.confidence ||
        REGIONS.indexOf(x.region) - REGIONS.indexOf(y.region),
    )
    .slice(0, MAX_KEY_FINDINGS)
    .map((f, i) => ({ ...f, n: i + 1 }));
}

export type AreaRow = {
  region: RegionKey;
  /** Observation type, or 'unclear' when the region was seen but not judged, or null when not seen. */
  type: ObservationType | null;
  severity: number | 'unclear' | null;
  /** Confidence of the chosen observation (0 to 1), null when not judged. */
  confidence: number | null;
  /** The model's descriptive note for the region (already sanitised), empty when not seen. */
  note: string;
};

/** One row per region with the strongest confident observation across usable angles. */
export function buildAreaRows(
  analyses: readonly DisplayAnalysis[],
  minConfidence: number = DISPLAY_MIN_CONFIDENCE,
): AreaRow[] {
  return REGIONS.map((region) => {
    let row: AreaRow = { region, type: null, severity: null, confidence: null, note: '' };
    for (const a of analyses) {
      if (!a.usable || !REGIONS_BY_ANGLE[a.angle].includes(region)) continue;
      const r = a.observation.regions.find((x) => x.region === region);
      if (!r || !r.visible) continue;
      for (const ob of r.observations) {
        if (ob.type === 'unclear' || ob.confidence < minConfidence) {
          if (row.type === null)
            row = { region, type: 'unclear', severity: 'unclear', confidence: null, note: r.note_id };
          continue;
        }
        const cur = typeof row.severity === 'number' ? row.severity : -1;
        if (ob.severity > cur || (row.type === 'unclear' && ob.type === 'none'))
          row = { region, type: ob.type, severity: ob.severity, confidence: ob.confidence, note: r.note_id };
      }
    }
    return row;
  });
}
