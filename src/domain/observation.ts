import { z } from 'zod';

/** AI observation schema (prompt section 8.3). Enforced by the provider's structured output and again here. */

import { OBSERVATION_TYPES, QUALITY_ISSUES, REGIONS } from './taxonomy';

export * from './taxonomy';

const confidence = z.number().min(0).max(1);

/**
 * Where a finding is visible (D085): one box per spot or patch, as [ymin, xmin, ymax, xmax] normalised
 * to 0..1000 on the analysed (unmirrored) photo, the layout Gemini is trained to localise with. The
 * overlay draws a marker on each box, so the annotation shows the evidence, not only the region.
 */
export const BoxSchema = z.array(z.int().min(0).max(1000)).min(4).max(4);
export const MAX_BOXES_PER_FINDING = 12;

export const ObservationItemSchema = z.object({
  type: z.enum(OBSERVATION_TYPES),
  /** 0 none, 1 mild (Ringan), 2 moderate (Sedang), 3 marked (Tinggi). Integer range, not literals: the
   * model's JSON Schema subset supports minimum and maximum but not const. */
  severity: z.int().min(0).max(3),
  confidence,
  /** Optional for older stored observations; the v2 prompt asks for it on every visible finding. */
  boxes: z.array(BoxSchema).max(MAX_BOXES_PER_FINDING).optional(),
});

export const RegionObservationSchema = z.object({
  region: z.enum(REGIONS),
  visible: z.boolean(),
  observations: z.array(ObservationItemSchema).max(6),
  note_id: z.string().max(240),
});

export const ObservationSchema = z.object({
  photo_quality: z.object({
    usable: z.boolean(),
    issues: z.array(z.enum(QUALITY_ISSUES)).max(9),
    confidence,
  }),
  regions: z.array(RegionObservationSchema).max(8),
  overall: z.object({ summary_id: z.string().max(400), confidence }),
});

export type Box = [number, number, number, number];
export type ObservationItem = z.infer<typeof ObservationItemSchema>;
export type RegionObservation = z.infer<typeof RegionObservationSchema>;
export type Observation = z.infer<typeof ObservationSchema>;

/** Keywords that multiply the model's constrained-decoding states (D088). */
const BOUND_KEYWORDS = [
  'minimum',
  'maximum',
  'minItems',
  'maxItems',
  'minLength',
  'maxLength',
  'exclusiveMinimum',
  'exclusiveMaximum',
];

function stripBounds(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(stripBounds);
  if (!node || typeof node !== 'object') return node;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(node)) if (!BOUND_KEYWORDS.includes(k)) out[k] = stripBounds(v);
  return out;
}

/**
 * JSON Schema handed to the model's structured output mode: the structure, the types, and the enums,
 * but no numeric or length bounds. Gemini refuses a schema whose bounds create too many decoding
 * states ("too many states for serving", found by the first live call, D088). The bounds are enforced
 * after the call instead: `repairModelJson` clamps and trims, then `ObservationSchema` validates.
 */
export function observationJsonSchema(): Record<string, unknown> {
  const s = z.toJSONSchema(ObservationSchema, { target: 'draft-2020-12' }) as Record<string, unknown>;
  // The "$schema" keyword is outside the documented subset; drop it to keep the request minimal.
  delete s.$schema;
  return stripBounds(s) as Record<string, unknown>;
}

const clamp = (v: unknown, lo: number, hi: number, int: boolean): unknown => {
  if (typeof v !== 'number' || !Number.isFinite(v)) return v;
  const c = Math.min(hi, Math.max(lo, v));
  return int ? Math.round(c) : c;
};
const cut = (v: unknown, n: number): unknown => (typeof v === 'string' ? v.slice(0, n) : v);

/**
 * Brings a model answer within the bounds the schema no longer sends (D088): trims texts and lists,
 * keeps only well-formed four-number boxes, and clamps box coordinates to the grid. Severities and
 * confidences are never adjusted: a value out of range fails the strict validation that follows (and
 * the pipeline retries once), because clamping could overstate a finding.
 */
export function repairModelJson(json: unknown): unknown {
  if (!json || typeof json !== 'object') return json;
  const o = json as Record<string, unknown>;
  const pq = o.photo_quality as Record<string, unknown> | undefined;
  if (pq && typeof pq === 'object') {
    if (Array.isArray(pq.issues)) pq.issues = pq.issues.slice(0, 9);
  }
  const ov = o.overall as Record<string, unknown> | undefined;
  if (ov && typeof ov === 'object') {
    ov.summary_id = cut(ov.summary_id, 400);
  }
  if (Array.isArray(o.regions)) {
    o.regions = o.regions.slice(0, 8);
    for (const r of o.regions as Record<string, unknown>[]) {
      if (!r || typeof r !== 'object') continue;
      r.note_id = cut(r.note_id, 240);
      if (!Array.isArray(r.observations)) continue;
      r.observations = r.observations.slice(0, 6);
      for (const ob of r.observations as Record<string, unknown>[]) {
        if (!ob || typeof ob !== 'object') continue;
        if (Array.isArray(ob.boxes))
          ob.boxes = ob.boxes
            .filter(
              (b): b is number[] =>
                Array.isArray(b) &&
                b.length === 4 &&
                b.every((x) => typeof x === 'number' && Number.isFinite(x)),
            )
            .map((b) => b.map((x) => clamp(x, 0, 1000, true) as number))
            .slice(0, MAX_BOXES_PER_FINDING);
      }
    }
  }
  return o;
}
