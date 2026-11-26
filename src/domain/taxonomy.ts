/**
 * Observation taxonomy without any validation library, so client bundles that only need the keys
 * stay small and never load Zod (Zod 4 probes `new Function`, which the strict CSP blocks).
 */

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

export const SEVERITY_LEVELS = [0, 1, 2, 3] as const;
export type Severity = (typeof SEVERITY_LEVELS)[number];
