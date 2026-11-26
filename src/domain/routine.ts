import type { Profile } from './questionnaire';
import type { ProductKey } from './recommendation';

/**
 * Routine builder: lays out the recommended products as morning and evening steps.
 * It never adds a product that the recommendation did not contain. When no cleanser is recommended,
 * a generic, product-free "gentle cleanser" step is shown. No sun step: the prototype map has no
 * URIAGE sun product (DECISIONS.md D039).
 */

export type StepType = 'cleanse' | 'mist' | 'treat' | 'moisturize' | 'repair';

export const PRODUCT_STEP: Record<ProductKey, StepType> = {
  hyseacClean: 'cleanse',
  thermal: 'mist',
  serum: 'treat',
  hyseac3: 'treat',
  depiderm: 'treat',
  gel: 'moisturize',
  xemose: 'moisturize',
  bariederm: 'repair',
};

const STEP_ORDER: StepType[] = ['cleanse', 'mist', 'treat', 'moisturize', 'repair'];

export type RoutineStep = { step: StepType; product: ProductKey | null };

export type Routine = {
  morning: RoutineStep[];
  evening: RoutineStep[];
  followUpWeeks: readonly [number, number];
  /** Fragile profiles get a short routine and a gentle note. */
  keepShort: boolean;
};

export const ROUTINE_CONFIG = { followUpWeeks: [2, 4] as const };

function orderSteps(keys: readonly ProductKey[]): RoutineStep[] {
  const steps: RoutineStep[] = keys.map((k) => ({ step: PRODUCT_STEP[k], product: k }));
  if (!steps.some((s) => s.step === 'cleanse')) steps.push({ step: 'cleanse', product: null });
  return steps.sort((a, b) => STEP_ORDER.indexOf(a.step) - STEP_ORDER.indexOf(b.step));
}

export function buildRoutine(keys: readonly ProductKey[], profile: Profile): Routine {
  const all = orderSteps(keys);
  // Intensive repair care is an evening step when another moisturizer is available in the morning.
  const hasDayMoisturizer = keys.some((k) => PRODUCT_STEP[k] === 'moisturize');
  const morning = all.filter((s) => !(s.step === 'repair' && hasDayMoisturizer));
  return {
    morning,
    evening: all,
    followUpWeeks: ROUTINE_CONFIG.followUpWeeks,
    keepShort: profile === 'fragile',
  };
}
