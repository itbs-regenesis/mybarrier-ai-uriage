/**
 * Event master data (owner request, 2026-11-26): the app runs at a URIAGE event, not per store.
 * The Guardian store and the Dermo Advisor are chosen only when the DA records the outcome.
 * Lists are code constants (no store or user tables); change them here and redeploy.
 */

/** Guardian stores, exactly as supplied by the owner (Guardian naming). */
export const GUARDIAN_STORES = [
  'GUARD AEON MALL BSD 2',
  'GUARD AEON MALL SENTUL CITY',
  'GUARD AEON TANJUNG BARAT',
  'GUARD BINTARO LIFE STYLE',
  'GUARD EMPORIUM PLUIT MALL',
  'GUARD GANDARIA CITY MALL 2',
  'GUARD GRAND INDONESIA 2',
  'GUARD HERO PURI INDAH MALL',
  'GUARD KOTA KASABLANKA',
  'GUARD KUNINGAN CITY',
  'GUARD LIPPO KARAWACI',
  'GUARD LIPPO MALL PURI',
  'GUARD LIVING WORLD',
  'GUARD LIVING WORLD GRAND WISAT',
  'GUARD LIVING WORLD KOTA WISATA',
  'GUARD LOTTE SHOPPING AVENUE',
  'GUARD MALL ARTHA GADING 2',
  'GUARD MALL CENTRAL PARK',
  'GUARD MALL KELAPA GADING 2',
  'GUARD MALL PLUIT',
  'GUARD PACIFIC PLACE MALL',
  'GUARD PANTAI INDAH KAPUK',
  'GUARD PD INDAH MALL',
  'GUARD PLAZA BUARAN',
  'GUARD PLAZA INDONESIA 2',
  'GUARD PLAZA SENAYAN',
  'GUARD PONDOK INDAH MALL 3',
  'GUARD PURI INDAH MALL 2',
  'GUARD RUKO SABANG',
  'GUARD SUMMARECON DUA',
  'GUARD TAMAN ANGREK 2',
  'GUARD TANGERANG CITY MALL',
  'GUARDIAN MARGO CITY DEPOK 2',
  'GUARDIAN SUMMARECON MALL BEKAS',
] as const;
export type GuardianStore = (typeof GUARDIAN_STORES)[number];

/** Dermo Advisors on duty at the event. */
export const DA_NAMES = ['NINO', 'BOBI', 'SYAFIKA', 'DESI', 'SEKTI', 'BOGI', 'AYA', 'YATI'] as const;
export type DaName = (typeof DA_NAMES)[number];

export const REWARD_CODES = ['NONE', 'SAMPLE', 'GWP', 'PWP'] as const;
