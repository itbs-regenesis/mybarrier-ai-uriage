/**
 * Scoring and fusion configuration. One object, one version string. The version is stored with every
 * result (`scoring_version`), so a later change never rewrites how an old result was reached.
 * Changing any value below requires a new version string.
 */
export const SCORING_CONFIG = {
  version: '2.0.0',
  questionnaire: {
    /** Prototype thresholds: 0 to 4 stable, 5 to 9 stressed, 10 to 15 fragile. */
    stableMax: 4,
    stressedMax: 9,
  },
  photo: {
    /** Minimum confidence for the photo quality, the overall summary and each observation. */
    minConfidence: 0.6,
    /** Observation types that relate to barrier comfort and can raise the profile. */
    barrierTypes: ['redness', 'flaking', 'dryness_texture'] as const,
    /** Raise one level when at least `raiseMinRegions` regions show a barrier type at this severity or above. */
    raiseMinSeverity: 2,
    raiseMinRegions: 2,
    /** Or when any single region reaches this severity. */
    raiseSingleSeverity: 3,
    /** Prototype single finding (flakes or redness) needs at least this severity (2 = "Sedang"). */
    findingMinSeverity: 2,
    /** Redness or flaking at this severity suggests a gentle doctor consultation on Fragile results. */
    doctorSeverity: 3,
  },
} as const;

export type ScoringConfig = typeof SCORING_CONFIG;
