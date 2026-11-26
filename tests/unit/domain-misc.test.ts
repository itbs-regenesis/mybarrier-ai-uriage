import { describe, expect, it } from 'vitest';
import {
  findBlockedTerm,
  NEUTRAL_REGION_NOTE,
  NEUTRAL_SUMMARY,
  sanitizeObservation,
} from '@/domain/blocklist';
import { BOM, csvField, EXPORT_COLUMNS, toCsv } from '@/domain/csv';
import {
  CODE_ALPHABET,
  formatDeletionCode,
  generateDeletionCode,
  normalizeDeletionCode,
} from '@/domain/deletionCode';
import {
  canCreateConsultation,
  canUsePhoto,
  primaryButtonEnabled,
  resolveConsentChoice,
} from '@/domain/consent';
import {
  AnswersSchema,
  CreateConsultationSchema,
  OfflineConsultationSchema,
  OutcomeSchema,
} from '@/domain/api';
import { ObservationSchema, observationJsonSchema } from '@/domain/observation';
import { buildRoutine } from '@/domain/routine';
import { uuidv7, UUID_RE } from '@/domain/uuid';
import { makeObservation } from './fixtures';

describe('diagnostic blocklist', () => {
  it.each([
    'Tampak seperti eksim ringan',
    'Possible ROSACEA on the cheeks',
    'Kemungkinan dermatitis kontak',
    'Ada infeksi di dagu',
    'Kulit berjerawat di dahi',
    'Disebabkan oleh cuaca',
    'Sebaiknya gunakan produk Uriage',
    'Skin barrier rusak pada pipi',
    'Tanda alergi',
  ])('blocks: %s', (text) => {
    expect(findBlockedTerm(text)).not.toBeNull();
  });

  it.each([
    'Tampak sedikit kemerahan pada pipi kiri.',
    'Area dahi tampak berkilap.',
    'Tekstur kulit tampak sedikit kering di dagu.',
    'Pencahayaan membuat area ini kurang jelas.',
  ])('allows descriptive text: %s', (text) => {
    expect(findBlockedTerm(text)).toBeNull();
  });

  it('is accent and case insensitive and does not match inside unrelated words', () => {
    expect(findBlockedTerm('ECZÉMA')).not.toBeNull();
    expect(findBlockedTerm('pemburukan')).toBeNull();
  });

  it('replaces blocked notes and summaries with neutral text and reports them', () => {
    const o = makeObservation([{ region: 'chin', type: 'redness', severity: 2 }], {
      notes: 'Seperti rosacea',
    });
    o.overall.summary_id = 'Kemungkinan dermatitis';
    const { observation, report } = sanitizeObservation(o);
    expect(observation.regions[0]!.note_id).toBe(NEUTRAL_REGION_NOTE);
    expect(observation.overall.summary_id).toBe(NEUTRAL_SUMMARY);
    expect(report).toEqual({ replacedNotes: 1, replacedSummary: true, terms: ['rosacea', 'dermatitis'] });
  });

  it('strips markup and control characters and caps the length', () => {
    const o = makeObservation([{ region: 'chin', type: 'redness', severity: 1 }], {
      notes: `<b>Tampak</b>\u0007 ${'a'.repeat(300)}`,
    });
    const note = sanitizeObservation(o).observation.regions[0]!.note_id;
    expect(note).not.toMatch(/[<>\u0007]/);
    expect(note.length).toBeLessThanOrEqual(200);
  });
});

describe('CSV export', () => {
  it('starts with a BOM, uses the agreed 14 columns, CRLF, and quotes every field', () => {
    const csv = toCsv([
      {
        consultation_id: 'id-1',
        timestamp: '2026-11-26T03:00:00.000Z',
        store: 'Guardian "GI"',
        da: 'dina',
        age_range: '25-34',
        profile: 'stressed',
        basis: 'questionnaire',
        score: 6,
        concern: 'barrier',
        purchase: true,
        sku_count: 2,
        basket_idr: 450000,
        reward: 'SAMPLE',
        notes: 'line1\nline2',
      },
    ]);
    expect(csv.startsWith(BOM)).toBe(true);
    const lines = csv.slice(1).split('\r\n');
    expect(lines[0]).toBe(EXPORT_COLUMNS.map((c) => `"${c}"`).join(','));
    expect(EXPORT_COLUMNS).toHaveLength(14);
    expect(lines[1]).toContain('"Guardian ""GI"""');
    expect(lines[1]).toContain('"line1\nline2"');
  });

  it('neutralises spreadsheet formulas', () => {
    expect(csvField('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
    expect(csvField('+62')).toBe(`"'+62"`);
    expect(csvField('-1')).toBe(`"'-1"`);
    expect(csvField('@x')).toBe(`"'@x"`);
    expect(csvField(null)).toBe('""');
  });
});

describe('deletion code', () => {
  it('has 8 characters from the unambiguous alphabet', () => {
    const code = generateDeletionCode((n) => crypto.getRandomValues(new Uint8Array(n)));
    expect(code).toMatch(/^[0-9A-HJKMNP-TV-Z]{8}$/);
    expect(CODE_ALPHABET).not.toMatch(/[ILOU]/);
  });

  it('normalises what people type', () => {
    expect(normalizeDeletionCode('abcd efgh')).toBe('ABCDEFGH');
    expect(normalizeDeletionCode('0O1I-L234')).toBe('00111234');
    expect(normalizeDeletionCode('ABC')).toBeNull();
    expect(normalizeDeletionCode('ABCDEFGU')).toBeNull();
    expect(formatDeletionCode('ABCDEFGH')).toBe('ABCD EFGH');
  });
});

describe('consent gating', () => {
  it('needs consent A for anything and A plus B for photos', () => {
    expect(canCreateConsultation({ a: false, b: true })).toBe(false);
    expect(canCreateConsultation({ a: true, b: false })).toBe(true);
    expect(canUsePhoto({ a: true, b: false })).toBe(false);
    expect(canUsePhoto({ a: false, b: true })).toBe(false);
    expect(canUsePhoto({ a: true, b: true })).toBe(true);
    expect(primaryButtonEnabled({ a: false, b: true })).toBe(false);
  });

  it('resolves the three consent buttons', () => {
    expect(resolveConsentChoice('decline', { a: true, b: true })).toBeNull();
    expect(resolveConsentChoice('agree', { a: false, b: true })).toBeNull();
    expect(resolveConsentChoice('agree', { a: true, b: true })).toEqual({ a: true, b: true });
    expect(resolveConsentChoice('agree_without_photo', { a: true, b: true })).toEqual({ a: true, b: false });
  });

  it('the API schema refuses a consultation without consent A or for a minor', () => {
    const base = { ageRange: '25-34', consent: { consentVersionId: uuidv7(), a: true, b: false } };
    expect(CreateConsultationSchema.safeParse(base).success).toBe(true);
    expect(
      CreateConsultationSchema.safeParse({ ...base, consent: { ...base.consent, a: false } }).success,
    ).toBe(false);
    expect(CreateConsultationSchema.safeParse({ ...base, ageRange: 'under18' }).success).toBe(false);
    expect(CreateConsultationSchema.safeParse({ ...base, name: 'x' }).success).toBe(false);
  });
});

describe('schemas', () => {
  it('answers need exactly six indexes 0 to 3', () => {
    expect(AnswersSchema.safeParse({ answers: [0, 1, 2, 3, 0, 1] }).success).toBe(true);
    expect(AnswersSchema.safeParse({ answers: [0, 1, 2, 3, 0] }).success).toBe(false);
    expect(AnswersSchema.safeParse({ answers: [0, 1, 2, 3, 0, 4] }).success).toBe(false);
  });

  it('outcome without purchase must have zero SKU and basket', () => {
    expect(
      OutcomeSchema.safeParse({ purchase: false, skuCount: 0, basketIdr: 0, reward: 'NONE', notes: '' })
        .success,
    ).toBe(true);
    expect(
      OutcomeSchema.safeParse({ purchase: false, skuCount: 2, basketIdr: 0, reward: 'NONE' }).success,
    ).toBe(false);
    expect(
      OutcomeSchema.safeParse({ purchase: true, skuCount: 51, basketIdr: 0, reward: 'NONE' }).success,
    ).toBe(false);
  });

  it('offline bundle requires a valid deletion code', () => {
    const now = new Date().toISOString();
    const ok = {
      id: uuidv7(),
      startedAt: now,
      finishedAt: now,
      ageRange: '18-24',
      consent: { consentVersionId: uuidv7(), a: true, b: false },
      answers: [0, 0, 0, 0, 0, 0],
      deletionCode: 'ABCDEFGH',
    };
    expect(OfflineConsultationSchema.safeParse(ok).success).toBe(true);
    expect(OfflineConsultationSchema.safeParse({ ...ok, deletionCode: 'abcdefgh' }).success).toBe(false);
  });

  it('observation schema validates and exports a JSON schema for structured output', () => {
    expect(
      ObservationSchema.safeParse(makeObservation([{ region: 'nose', type: 'redness', severity: 2 }]))
        .success,
    ).toBe(true);
    expect(ObservationSchema.safeParse({ photo_quality: {}, regions: [], overall: {} }).success).toBe(false);
    const bad = makeObservation([{ region: 'nose', type: 'redness', severity: 2 }]);
    (bad.regions[0]!.observations[0] as { severity: number }).severity = 4;
    expect(ObservationSchema.safeParse(bad).success).toBe(false);
    const js = JSON.stringify(observationJsonSchema());
    expect(js).toContain('"photo_quality"');
    expect(js).toContain('"under_eye_left"');
  });
});

describe('routine', () => {
  it('orders steps and adds a generic cleanser when none is recommended', () => {
    const r = buildRoutine(['thermal', 'gel', 'serum'], 'stable');
    expect(r.evening.map((s) => s.step)).toEqual(['cleanse', 'mist', 'treat', 'moisturize']);
    expect(r.evening[0]!.product).toBeNull();
    expect(r.followUpWeeks).toEqual([2, 4]);
  });

  it('keeps the recommended cleanser and never adds products', () => {
    const r = buildRoutine(['hyseacClean', 'hyseac3', 'bariederm'], 'fragile');
    expect(r.evening.map((s) => s.product)).toEqual(['hyseacClean', 'hyseac3', 'bariederm']);
    expect(r.keepShort).toBe(true);
  });

  it('keeps intensive repair care for the evening when a day moisturizer exists', () => {
    const r = buildRoutine(['xemose', 'thermal', 'bariederm'], 'fragile');
    expect(r.morning.map((s) => s.product)).not.toContain('bariederm');
    expect(r.evening.map((s) => s.product)).toContain('bariederm');
  });
});

describe('uuidv7', () => {
  it('is a valid, time-ordered version 7 UUID', () => {
    const a = uuidv7(1000);
    const b = uuidv7(2000);
    expect(a).toMatch(UUID_RE);
    expect(a[14]).toBe('7');
    expect(a < b).toBe(true);
  });
});
