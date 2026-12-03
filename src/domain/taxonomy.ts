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
  'pores',
  'none',
  'unclear',
] as const;
export type ObservationType = (typeof OBSERVATION_TYPES)[number];

/**
 * What exactly was seen inside a category (D118), so a category such as blemish is explained: an active
 * pimple, a mark, a blackhead. The model returns these keys only; the wording is ours (src/copy/id.ts).
 */
export const OBSERVATION_DETAILS = [
  'pimple',
  'whitehead',
  'blackhead',
  'red_mark',
  'brown_mark',
  'sun_spot',
  'uneven_tone',
  'under_eye_dark',
  'around_blemish',
  'irritation_like',
  'rough_texture',
  'fine_lines',
] as const;
export type ObservationDetail = (typeof OBSERVATION_DETAILS)[number];
export const MAX_DETAILS = 4;

/** Which details belong to which category. A detail under another category is dropped. */
export const DETAILS_BY_TYPE: Record<ObservationType, readonly ObservationDetail[]> = {
  redness: ['irritation_like', 'around_blemish'],
  flaking: [],
  dryness_texture: ['rough_texture', 'fine_lines'],
  shine_oiliness: [],
  blemish: ['pimple', 'red_mark', 'blackhead', 'whitehead'],
  dark_spot: ['brown_mark', 'sun_spot', 'uneven_tone', 'under_eye_dark'],
  dullness: ['under_eye_dark'],
  pores: [],
  none: [],
  unclear: [],
};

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
