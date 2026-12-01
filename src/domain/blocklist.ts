import type { Observation } from './observation';

/**
 * Post-validation of AI text (prompt 8.3). Notes must be descriptive only: no disease names, no causes,
 * no product or treatment advice. Any note that matches is replaced by a neutral note.
 * Matching is case and accent insensitive on whole words or word prefixes.
 */

/** Diagnostic or medical-condition terms (Indonesian and English). */
export const DIAGNOSTIC_TERMS = [
  'eksim',
  'eczema',
  'dermatitis',
  'rosacea',
  'rosasea',
  'psoriasis',
  'psoriasis',
  'infeksi',
  'infection',
  'infected',
  'jamur',
  'fungal',
  'fungus',
  'bakteri',
  'bacteria',
  'bacterial',
  'alergi',
  'allergy',
  'allergic',
  'melasma',
  'vitiligo',
  'kanker',
  'cancer',
  'melanoma',
  'karsinoma',
  'carcinoma',
  'tumor',
  'lupus',
  'herpes',
  'kurap',
  'panu',
  'kudis',
  'scabies',
  'akne',
  'acne',
  'jerawat',
  'diagnos',
  'penyakit',
  'disease',
  'disorder',
  'gangguan kulit',
  'sindrom',
  'syndrome',
  'kelainan',
  'luka bakar',
  'burn',
  'lesi',
  'lesion',
  'peradangan',
  'inflamasi',
  'inflammation',
  'meradang',
  // Clinical names of spot kinds (prompt v7 describes spots in detail, D114); "komedo" stays allowed.
  'pustul',
  'papul',
  'nodul',
  'kista',
  'cyst',
  'abses',
  'abscess',
  'urtikaria',
  'urticaria',
  'biduran',
  'keratosis',
  'seborea',
  'seboroik',
  'seborrheic',
  'impetigo',
  'selulitis',
  'cellulitis',
  'kerusakan skin barrier',
  'barrier damage',
  'damaged barrier',
  'skin barrier rusak',
  'pasien',
  'patient',
] as const;

/** Cause statements and treatment or product advice. */
export const ADVICE_OR_CAUSE_TERMS = [
  'disebabkan',
  'penyebab',
  'akibat',
  'caused',
  'because of',
  'due to',
  'obat',
  'medication',
  'medicine',
  'steroid',
  'antibiotik',
  'antibiotic',
  'salep',
  'ointment',
  'resep',
  'prescription',
  'terapi',
  'therapy',
  'treatment',
  'pengobatan',
  'sembuh',
  'cure',
  'gunakan',
  'pakai',
  'oleskan',
  'rekomendasi',
  'recommend',
  'produk',
  'product',
  'uriage',
  'segera ke dokter',
  'harus',
  'must',
] as const;

export const NEUTRAL_REGION_NOTE = 'Observasi visual pada area ini, bukan diagnosis.';
export const NEUTRAL_SUMMARY = 'Ringkasan observasi visual dari foto. Hasil ini bukan diagnosis medis.';
export const MAX_NOTE_LENGTH = 200;

export function normalizeText(s: string): string {
  return s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const ALL_TERMS = [...DIAGNOSTIC_TERMS, ...ADVICE_OR_CAUSE_TERMS];
const TERM_RE = new RegExp(
  `(^|[^a-z0-9])(${ALL_TERMS.map((t) => escapeRe(normalizeText(t))).join('|')})`,
  'i',
);

/**
 * Stems matched anywhere inside a word, because Indonesian affixes wrap them
 * (ber-jerawat, ter-infeksi, me-radang, peng-obat-an).
 */
export const STEM_TERMS = [
  'jerawat',
  'eksim',
  'alergi',
  'infeksi',
  'radang',
  'jamur',
  'diagnos',
  'penyakit',
  'dermatit',
  'rosace',
  'psorias',
  'eczem',
  'sembuh',
  'obati',
] as const;
const STEM_RE = new RegExp(`(${STEM_TERMS.map(escapeRe).join('|')})`, 'i');

export function findBlockedTerm(text: string): string | null {
  const n = normalizeText(text);
  const m = TERM_RE.exec(n);
  if (m) return m[2] ?? null;
  const s = STEM_RE.exec(n);
  return s ? (s[1] ?? null) : null;
}

/** Strips control characters, markup brackets and excess whitespace, and caps the length. */
export function cleanNote(text: string): string {
  return text
    .replace(/[\u0000-\u001f\u007f<>]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_NOTE_LENGTH);
}

export type SanitizeReport = { replacedNotes: number; replacedSummary: boolean; terms: string[] };

/** Returns a copy of the observation whose free text is safe to show, and what was replaced. */
export function sanitizeObservation(o: Observation): { observation: Observation; report: SanitizeReport } {
  const terms: string[] = [];
  let replacedNotes = 0;
  const regions = o.regions.map((r) => {
    const note = cleanNote(r.note_id);
    const hit = findBlockedTerm(note);
    if (hit || note.length === 0) {
      if (hit) terms.push(hit);
      replacedNotes++;
      return { ...r, note_id: NEUTRAL_REGION_NOTE };
    }
    return { ...r, note_id: note };
  });
  const summary = cleanNote(o.overall.summary_id);
  const sHit = findBlockedTerm(summary);
  if (sHit) terms.push(sHit);
  const replacedSummary = Boolean(sHit) || summary.length === 0;
  return {
    observation: {
      ...o,
      regions,
      overall: { ...o.overall, summary_id: replacedSummary ? NEUTRAL_SUMMARY : summary },
    },
    report: { replacedNotes, replacedSummary, terms },
  };
}
