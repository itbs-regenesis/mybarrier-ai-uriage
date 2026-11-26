import { z } from 'zod';

/** AI observation schema (prompt section 8.3). Enforced by the provider's structured output and again here. */

export const ANGLES = ['front', 'left', 'right'] as const;
export type Angle = (typeof ANGLES)[number];

export const REGIONS = [
  'forehead',
  'left_cheek',
  'right_cheek',
  'nose',
  'chin',
  'perioral',
  'under_eye_left',
  'under_eye_right',
] as const;
export type RegionKey = (typeof REGIONS)[number];

export const OBSERVATION_TYPES = [
  'redness',
  'flaking',
  'dryness_texture',
  'shine_oiliness',
  'blemish',
  'dark_spot',
  'dullness',
  'none',
  'unclear',
] as const;
export type ObservationType = (typeof OBSERVATION_TYPES)[number];

export const QUALITY_ISSUES = [
  'too_dark',
  'too_bright',
  'blurry',
  'heavy_filter',
  'makeup_heavy',
  'occluded',
  'multiple_faces',
  'no_face',
  'color_cast',
] as const;
export type QualityIssue = (typeof QUALITY_ISSUES)[number];

const confidence = z.number().min(0).max(1);

export const ObservationItemSchema = z.object({
  type: z.enum(OBSERVATION_TYPES),
  /** 0 none, 1 mild (Ringan), 2 moderate (Sedang), 3 marked (Tinggi). Integer range, not literals: the
   * model's JSON Schema subset supports minimum and maximum but not const. */
  severity: z.int().min(0).max(3),
  confidence,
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

export type ObservationItem = z.infer<typeof ObservationItemSchema>;
export type RegionObservation = z.infer<typeof RegionObservationSchema>;
export type Observation = z.infer<typeof ObservationSchema>;

/** JSON Schema handed to the model's structured output mode. */
export function observationJsonSchema(): Record<string, unknown> {
  const s = z.toJSONSchema(ObservationSchema, { target: 'draft-2020-12' }) as Record<string, unknown>;
  // The "$schema" keyword is outside the documented subset; drop it to keep the request minimal.
  delete s.$schema;
  return s;
}

export const SEVERITY_LEVELS = [0, 1, 2, 3] as const;
export type Severity = (typeof SEVERITY_LEVELS)[number];
