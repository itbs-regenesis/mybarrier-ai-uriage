import type { PhotoFinding } from './photoSignal';
import type { Concern, Profile } from './questionnaire';

/** Product keys from the prototype's `products` object. */
export const PRODUCT_KEYS = [
  'thermal',
  'serum',
  'gel',
  'bariederm',
  'hyseacClean',
  'hyseac3',
  'depiderm',
  'xemose',
  // Routine cleansers (D091): not in the prototype map; used only for the cleanser step of the routine.
  'bariedermClean',
  'depidermClean',
  'xemoseClean',
  // Hyséac Serum replaces Cica Daily Serum for blemish (D101).
  'hyseacSerum',
  // Morning sunscreen of the routine (D101); never one of the three product cards.
  'bariesunMat',
  'bariesunAqua',
] as const;
export type ProductKey = (typeof PRODUCT_KEYS)[number];

/** Which prototype branch produced the list; the subtitle and DA tip copy are keyed by it. */
export type RecommendationVariant =
  | 'blemish'
  | 'darkspot'
  | 'dry'
  | 'barrier_stable'
  | 'barrier_stressed'
  | 'barrier_fragile'
  | 'photo_override';

export type RecommendationContext = {
  /** Score of question 2 (redness, heat, itch, irritation), 0 to 3. */
  q2Score: number;
  /** Score of question 3 (stinging), 0 to 3. */
  q3Score: number;
  /** Prototype photo finding; null or unclear or none means no override. */
  photoFinding: PhotoFinding | null;
};

export type Recommendation = {
  keys: ProductKey[];
  variant: RecommendationVariant;
  /** The branch that would have applied without the photo override (for audit and display). */
  baseVariant: Exclude<RecommendationVariant, 'photo_override'>;
};

/**
 * Port of the base mapping in the prototype's renderReco(). First match wins. One deliberate change
 * (D101): for blemish without a Fragile profile, Hyséac Serum (the anti-blemish serum of the same
 * range, listed at Guardian) replaces Cica Daily Serum and is applied before Hyséac 3-Regul+; a Fragile
 * profile keeps Bariéderm Cica-Cream instead of an active serum, as in the prototype.
 */
export function baseRecommendation(profile: Profile, concern: Concern): Omit<Recommendation, 'baseVariant'> {
  const fragile = profile === 'fragile';
  if (concern === 'blemish')
    return {
      keys: fragile ? ['hyseacClean', 'hyseac3', 'bariederm'] : ['hyseacClean', 'hyseacSerum', 'hyseac3'],
      variant: 'blemish',
    };
  if (concern === 'darkspot')
    return { keys: ['depiderm', 'thermal', fragile ? 'bariederm' : 'gel'], variant: 'darkspot' };
  if (concern === 'dry')
    return { keys: ['xemose', 'thermal', fragile ? 'bariederm' : 'gel'], variant: 'dry' };
  if (profile === 'stable') return { keys: ['thermal', 'gel', 'serum'], variant: 'barrier_stable' };
  if (profile === 'stressed') return { keys: ['thermal', 'serum', 'gel'], variant: 'barrier_stressed' };
  return { keys: ['thermal', 'bariederm', 'serum'], variant: 'barrier_fragile' };
}

/** At most three products in a routine (the prototype shows three product cards). */
export const MAX_PRODUCTS = 3;

/**
 * Puts the photo's priority product first and keeps the base routine (D089). When that makes four
 * products, the optional mist (Eau Thermale) goes first, otherwise the last base product.
 */
export function prioritise(priority: ProductKey, base: readonly ProductKey[]): ProductKey[] {
  const keys = [priority, ...base.filter((k) => k !== priority)];
  while (keys.length > MAX_PRODUCTS) {
    const mist = keys.indexOf('thermal');
    keys.splice(mist > 0 ? mist : keys.length - 1, 1);
  }
  return keys;
}

/**
 * recommend(profile, concern, context): the prototype mapping, then the prototype photo trigger
 * (DECISIONS.md D027, D028) with the same priority product. Since D089 the photo no longer replaces
 * the routine with that single product (which made most results identical: Gel-Cream only, even for a
 * Fragile profile); it moves the priority product to the front of the base routine.
 */
export function recommend(profile: Profile, concern: Concern, ctx: RecommendationContext): Recommendation {
  const base = baseRecommendation(profile, concern);
  const baseVariant = base.variant as Recommendation['baseVariant'];
  const finding = ctx.photoFinding;
  if (finding === 'flakes' || finding === 'redness') {
    const discomfort = ctx.q2Score >= 2 || ctx.q3Score >= 2;
    if (discomfort || concern === 'barrier' || concern === 'dry') {
      const priority: ProductKey = concern === 'dry' && finding === 'flakes' ? 'xemose' : 'gel';
      return { keys: prioritise(priority, base.keys), variant: 'photo_override', baseVariant };
    }
  }
  return { keys: base.keys, variant: base.variant, baseVariant };
}

/** Recommendations only ever include active products (prompt section 6). Inactive ones are dropped, never substituted. */
export function onlyActive(keys: readonly ProductKey[], active: ReadonlySet<string>): ProductKey[] {
  return keys.filter((k) => active.has(k));
}
