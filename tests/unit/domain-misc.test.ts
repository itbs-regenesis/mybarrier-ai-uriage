import { describe, expect, it } from 'vitest';
import {
  findBlockedTerm,
  NEUTRAL_REGION_NOTE,
  NEUTRAL_SUMMARY,
  sanitizeObservation,
} from '@/domain/blocklist';
import {
  BOM,
  csvField,
  EXPORT_COLUMNS,
  LEAD_COLUMNS,
  toCsv,
  toLeadCsv,
  type LeadExportRow,
} from '@/domain/csv';
import { formatPhone } from '@/domain/contact';
import { canStartConsultation, canUsePhoto, resolveConsentChoice } from '@/domain/consent';
import { AnswersSchema, CreateConsultationSchema, EmailFieldsSchema, OutcomeSchema } from '@/domain/api';
import { DA_NAMES, GUARDIAN_STORES } from '@/domain/event';
import { ObservationSchema, observationJsonSchema } from '@/domain/observation';
import { buildRoutine, routineCleanser, routineSunscreen } from '@/domain/routine';
import { recommend } from '@/domain/recommendation';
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
    'Tampak pustula di pipi',
    'Beberapa papula kecil',
    'Ada kista di dagu',
  ])('blocks: %s', (text) => {
    expect(findBlockedTerm(text)).not.toBeNull();
  });

  it.each([
    'Tampak sedikit kemerahan pada pipi kiri.',
    'Area dahi tampak berkilap.',
    'Tekstur kulit tampak sedikit kering di dagu.',
    'Pencahayaan membuat area ini kurang jelas.',
    'Tampak beberapa komedo dan bekas bintik di hidung.',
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

  it('writes customer leads with their own columns and neutralises a formula in a name (D117)', () => {
    const row = Object.fromEntries(LEAD_COLUMNS.map((c) => [c, ''])) as LeadExportRow;
    const csv = toLeadCsv([{ ...row, name: '=cmd()', phone: formatPhone('081234567890') }]);
    const lines = csv.slice(1).split('\r\n');
    expect(lines[0]).toBe(LEAD_COLUMNS.map((c) => `"${c}"`).join(','));
    expect(lines[1]).toContain(`"'=cmd()"`);
    expect(lines[1]).toContain('"0812-3456-7890"');
  });

  it('neutralises spreadsheet formulas', () => {
    expect(csvField('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
    expect(csvField('+62')).toBe(`"'+62"`);
    expect(csvField('-1')).toBe(`"'-1"`);
    expect(csvField('@x')).toBe(`"'@x"`);
    expect(csvField(null)).toBe('""');
  });
});

describe('consent gating (photo step mandatory, D067)', () => {
  it('needs both consents to start and to use the camera', () => {
    expect(canStartConsultation({ a: false, b: true })).toBe(false);
    expect(canStartConsultation({ a: true, b: false })).toBe(false);
    expect(canStartConsultation({ a: true, b: true })).toBe(true);
    expect(canUsePhoto({ a: true, b: false })).toBe(false);
    expect(canUsePhoto({ a: true, b: true })).toBe(true);
  });

  it('resolves the two consent buttons', () => {
    expect(resolveConsentChoice('decline', { a: true, b: true })).toBeNull();
    expect(resolveConsentChoice('agree', { a: true, b: false })).toBeNull();
    expect(resolveConsentChoice('agree', { a: false, b: true })).toBeNull();
    expect(resolveConsentChoice('agree', { a: true, b: true })).toEqual({ a: true, b: true });
  });

  it('the API schema refuses a consultation without both consents, for a minor, or with extra fields', () => {
    const base = { ageRange: '25-34', consent: { consentVersionId: uuidv7(), a: true, b: true } };
    expect(CreateConsultationSchema.safeParse(base).success).toBe(true);
    expect(
      CreateConsultationSchema.safeParse({ ...base, consent: { ...base.consent, a: false } }).success,
    ).toBe(false);
    expect(
      CreateConsultationSchema.safeParse({ ...base, consent: { ...base.consent, b: false } }).success,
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

  it('outcome needs a listed Guardian store and DA; without purchase SKU and basket are zero', () => {
    const base = { storeName: GUARDIAN_STORES[0], daName: DA_NAMES[0], reward: 'NONE', notes: '' };
    expect(OutcomeSchema.safeParse({ ...base, purchase: false, skuCount: 0, basketIdr: 0 }).success).toBe(
      true,
    );
    expect(OutcomeSchema.safeParse({ ...base, purchase: false, skuCount: 2, basketIdr: 0 }).success).toBe(
      false,
    );
    expect(OutcomeSchema.safeParse({ ...base, purchase: true, skuCount: 51, basketIdr: 0 }).success).toBe(
      false,
    );
    expect(
      OutcomeSchema.safeParse({
        ...base,
        storeName: 'GUARDIAN UNKNOWN',
        purchase: false,
        skuCount: 0,
        basketIdr: 0,
      }).success,
    ).toBe(false);
    expect(
      OutcomeSchema.safeParse({ ...base, daName: 'BUDI', purchase: false, skuCount: 0, basketIdr: 0 })
        .success,
    ).toBe(false);
  });

  it('event lists match the owner list (34 stores, 8 DAs, no duplicates)', () => {
    expect(GUARDIAN_STORES).toHaveLength(34);
    expect(new Set(GUARDIAN_STORES).size).toBe(34);
    expect(DA_NAMES).toEqual(['NINO', 'BOBI', 'SYAFIKA', 'DESI', 'SEKTI', 'BOGI', 'AYA', 'YATI']);
  });

  it('a new consultation needs both consents and no identity fields', () => {
    const ok = {
      id: uuidv7(),
      ageRange: '18-24',
      consent: { consentVersionId: uuidv7(), a: true, b: true },
    };
    expect(CreateConsultationSchema.safeParse(ok).success).toBe(true);
    expect(CreateConsultationSchema.safeParse({ ...ok, consent: { ...ok.consent, b: false } }).success).toBe(
      false,
    );
    expect(CreateConsultationSchema.safeParse({ ...ok, email: 'a@b.co' }).success).toBe(false);
  });

  it('email form needs a valid address and the explicit consent', () => {
    expect(EmailFieldsSchema.safeParse({ email: 'pelanggan@contoh.co.id', consent: 'true' }).success).toBe(
      true,
    );
    expect(EmailFieldsSchema.safeParse({ email: 'bukan-email', consent: 'true' }).success).toBe(false);
    expect(EmailFieldsSchema.safeParse({ email: 'pelanggan@contoh.co.id', consent: 'false' }).success).toBe(
      false,
    );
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

  it('uses the URIAGE cleanser of the concern when none is recommended (D091)', () => {
    const all = new Set<string>(['bariedermClean', 'depidermClean', 'xemoseClean', 'hyseacClean']);
    const first = (
      keys: Parameters<typeof buildRoutine>[0],
      p: Parameters<typeof buildRoutine>[1],
      c: Parameters<typeof routineCleanser>[0],
    ) => buildRoutine(keys, p, c, all).evening[0]!.product;
    expect(first(['thermal', 'gel', 'serum'], 'stable', 'barrier')).toBe('bariedermClean');
    expect(first(['xemose', 'thermal', 'gel'], 'stressed', 'dry')).toBe('xemoseClean');
    expect(first(['depiderm', 'thermal', 'gel'], 'stable', 'darkspot')).toBe('depidermClean');
    expect(first(['depiderm', 'thermal', 'bariederm'], 'fragile', 'darkspot')).toBe('bariedermClean');
    expect(first(['hyseacClean', 'hyseac3', 'serum'], 'stable', 'blemish')).toBe('hyseacClean');
    // An inactive cleanser falls back to the generic step, never to another product.
    expect(
      buildRoutine(['thermal', 'gel', 'serum'], 'stable', 'barrier', new Set()).evening[0]!.product,
    ).toBeNull();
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

describe('blemish serum and morning sunscreen (D101)', () => {
  it('recommends Hyséac Serum for blemish unless the profile is Fragile', () => {
    const ctx = { q2Score: 0, q3Score: 0, photoFinding: null };
    expect(recommend('stable', 'blemish', ctx).keys).toEqual(['hyseacClean', 'hyseacSerum', 'hyseac3']);
    expect(recommend('stressed', 'blemish', ctx).keys).toEqual(['hyseacClean', 'hyseacSerum', 'hyseac3']);
    expect(recommend('fragile', 'blemish', ctx).keys).toEqual(['hyseacClean', 'hyseac3', 'bariederm']);
  });

  it('ends every morning routine with the Bariésun sunscreen of the concern, never in the evening', () => {
    const r = buildRoutine(['hyseacClean', 'hyseacSerum', 'hyseac3'], 'stable', 'blemish');
    expect(r.morning.map((s) => s.product)).toEqual(['hyseacClean', 'hyseacSerum', 'hyseac3', 'bariesunMat']);
    expect(r.evening.map((s) => s.product)).toEqual(['hyseacClean', 'hyseacSerum', 'hyseac3']);
    expect(routineSunscreen('darkspot')).toBe('bariesunAqua');
    expect(buildRoutine(['depiderm', 'thermal', 'gel'], 'stressed', 'darkspot').morning.at(-1)).toEqual({
      step: 'protect',
      product: 'bariesunAqua',
    });
    // An inactive sunscreen is left out, never replaced.
    const noSun = buildRoutine(['thermal', 'gel', 'serum'], 'stable', 'barrier', new Set(['bariedermClean']));
    expect(noSun.morning.some((s) => s.step === 'protect')).toBe(false);
  });
});
