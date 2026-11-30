import type { Concern, Profile } from './questionnaire';
import type { ProductKey } from './recommendation';

/**
 * Routine builder: lays out the recommended products as morning and evening steps.
 * When the recommendation has no cleanser, the cleanser step uses the URIAGE cleanser of the same
 * concern (D091); when that product is inactive, a generic, product-free "gentle cleanser" step is
 * shown. Every morning routine ends with a Bariésun SPF50+ sunscreen (D101, replacing D039): daily
 * broad-spectrum sun protection is the standard dermatology advice, and essential for dark spots and
 * blemish-prone skin. The sunscreen is a routine step only, never one of the three product cards.
 */

export type StepType = 'cleanse' | 'mist' | 'treat' | 'moisturize' | 'repair' | 'protect';

export const PRODUCT_STEP: Record<ProductKey, StepType> = {
  hyseacClean: 'cleanse',
  bariedermClean: 'cleanse',
  depidermClean: 'cleanse',
  xemoseClean: 'cleanse',
  thermal: 'mist',
  serum: 'treat',
  hyseacSerum: 'treat',
  hyseac3: 'treat',
  depiderm: 'treat',
  gel: 'moisturize',
  xemose: 'moisturize',
  bariederm: 'repair',
  bariesunMat: 'protect',
  bariesunAqua: 'protect',
};

const STEP_ORDER: StepType[] = ['cleanse', 'mist', 'treat', 'moisturize', 'repair', 'protect'];

export type RoutineStep = { step: StepType; product: ProductKey | null };

export type Routine = {
  morning: RoutineStep[];
  evening: RoutineStep[];
  followUpWeeks: readonly [number, number];
  /** Fragile profiles get a short routine and a gentle note. */
  keepShort: boolean;
};

export const ROUTINE_CONFIG = { followUpWeeks: [2, 4] as const };

/**
 * The routine cleanser for a concern (D091). Blemish uses Hyséac Cleansing Gel, which the prototype
 * already recommends; a Fragile profile with a dark spot concern gets the gentler Bariéderm gel.
 */
export function routineCleanser(concern: Concern, profile: Profile): ProductKey {
  if (concern === 'blemish') return 'hyseacClean';
  if (concern === 'dry') return 'xemoseClean';
  if (concern === 'darkspot' && profile !== 'fragile') return 'depidermClean';
  return 'bariedermClean';
}

/** The morning sunscreen (D101): the mattifying fluid for blemish-prone skin, the light fluid otherwise. */
export function routineSunscreen(concern: Concern): ProductKey {
  return concern === 'blemish' ? 'bariesunMat' : 'bariesunAqua';
}

function orderSteps(keys: readonly ProductKey[], cleanser: ProductKey | null): RoutineStep[] {
  const steps: RoutineStep[] = keys.map((k) => ({ step: PRODUCT_STEP[k], product: k }));
  if (!steps.some((s) => s.step === 'cleanse')) steps.push({ step: 'cleanse', product: cleanser });
  return steps.sort((a, b) => STEP_ORDER.indexOf(a.step) - STEP_ORDER.indexOf(b.step));
}

export function buildRoutine(
  keys: readonly ProductKey[],
  profile: Profile,
  concern?: Concern,
  active?: ReadonlySet<string>,
): Routine {
  const pick = concern ? routineCleanser(concern, profile) : null;
  const cleanser = pick && (!active || active.has(pick)) ? pick : null;
  const all = orderSteps(keys, cleanser);
  // Intensive repair care is an evening step when another moisturizer is available in the morning.
  const hasDayMoisturizer = keys.some((k) => PRODUCT_STEP[k] === 'moisturize');
  const morning = all.filter((s) => !(s.step === 'repair' && hasDayMoisturizer));
  const sun = concern ? routineSunscreen(concern) : null;
  if (sun && (!active || active.has(sun))) morning.push({ step: 'protect', product: sun });
  return {
    morning,
    evening: all,
    followUpWeeks: ROUTINE_CONFIG.followUpWeeks,
    keepShort: profile === 'fragile',
  };
}
