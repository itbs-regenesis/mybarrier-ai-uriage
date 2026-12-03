import { describe, expect, it } from 'vitest';
import { LeadSchema, OutcomeSchema } from '@/domain/api';
import { formatPhone, isEmail, normalizePhone } from '@/domain/contact';
import { buildAreaRows, buildBreakdown, buildKeyFindings, MAX_KEY_FINDINGS } from '@/domain/findings';
import { ObservationSchema, repairModelJson } from '@/domain/observation';
import { DA_NAMES, GUARDIAN_STORES } from '@/domain/event';
import { computePhotoSignal } from '@/domain/photoSignal';
import { describeError } from '@/server/logger';
import { front, makeObservation, side } from './fixtures';

describe('customer contact data (D115)', () => {
  it('judges an email address in the browser exactly like the server', () => {
    // A looser browser rule would enable the send button and then fail on save without naming the field.
    const addresses = [
      'sari@gmail.com',
      'a.b+c@mail.co.id',
      "o'neil@contoh.id",
      'sari@gmail.co,id',
      'sari..dewi@contoh.com',
      'sari.@contoh.com',
      '.sari@contoh.com',
      'sari@contoh..com',
      'sari@-contoh.com',
      'sari(1)@contoh.com',
      'sari@contoh.c0m',
      'sari@contoh_id.com',
      'sari@gmail.com.',
      'sari@@contoh.com',
      'sari@contoh',
    ];
    for (const email of addresses) {
      const server = LeadSchema.safeParse({ email, consent: true }).success;
      expect(isEmail(email), email).toBe(server);
    }
  });

  it('normalises phone numbers and refuses unusable ones', () => {
    expect(normalizePhone('')).toBe('');
    expect(normalizePhone('0812 3456-7890')).toBe('081234567890');
    expect(normalizePhone('+62 812 3456 7890')).toBe('081234567890');
    expect(normalizePhone('+62 0812-3456-7890')).toBe('081234567890');
    expect(normalizePhone('6281234567890')).toBe('081234567890');
    expect(normalizePhone('+65 9123 4567')).toBe('+6591234567');
    for (const bad of ['123', 'abc', '=1+1', '0812345678901234567'])
      expect(normalizePhone(bad), bad).toBeNull();
    expect(formatPhone('081234567890')).toBe('0812-3456-7890');
    expect(formatPhone('+6591234567')).toBe('intl +6591234567');
    expect(isEmail(' a@contoh.co.id ')).toBe(true);
    expect(isEmail('a@contoh')).toBe(false);
  });

  it('needs consent and at least one field; every field is optional on its own', () => {
    for (const one of [{ name: 'Sari' }, { phone: '081234567890' }, { email: 'a@contoh.co.id' }])
      expect(LeadSchema.safeParse({ ...one, consent: true }).success).toBe(true);
    expect(LeadSchema.safeParse({ consent: true }).success).toBe(false);
    expect(LeadSchema.safeParse({ name: '   ', consent: true }).success).toBe(false);
    expect(LeadSchema.safeParse({ name: 'Sari' }).success).toBe(false);
    expect(LeadSchema.safeParse({ name: 'Sari', consent: false }).success).toBe(false);
    expect(LeadSchema.safeParse({ phone: 'x', consent: true }).success).toBe(false);
    expect(LeadSchema.safeParse({ name: 'Sari', consent: true, address: 'x' }).success).toBe(false);
  });

  it('keeps the outcome valid without any customer data', () => {
    const body = {
      storeName: GUARDIAN_STORES[0],
      daName: DA_NAMES[0],
      purchase: false,
      skuCount: 0,
      basketIdr: 0,
      reward: 'NONE',
    };
    expect(OutcomeSchema.parse(body).lead).toBeUndefined();
  });

  it('never logs the parameters of a failed query', () => {
    const err = Object.assign(new Error('Failed query: insert into leads\nparams: Sari,081234567890'), {
      query: 'insert into leads',
      cause: { code: '23514', constraint_name: 'leads_contact_chk' },
    });
    const logged = JSON.stringify(describeError(err));
    expect(logged).not.toContain('081234567890');
    expect(logged).not.toContain('Sari');
    expect(logged).toContain('23514 leads_contact_chk');
  });
});

const usable = (a: ReturnType<typeof front>) => ({
  angle: a.angle,
  usable: true,
  observation: a.observation!,
});

describe('breakdown of the categories (D118, D119)', () => {
  const analyses = [
    front([
      { region: 'chin', type: 'blemish', severity: 2, details: ['pimple'] },
      { region: 'left_cheek', type: 'blemish', severity: 1, details: ['red_mark'] },
      { region: 'nose', type: 'pores', severity: 1 },
    ]),
    side('left', [{ region: 'left_cheek', type: 'blemish', severity: 1, details: ['blackhead'] }]),
  ].map(usable);

  it('explains each category by what was seen and where, merged over the angles', () => {
    const [blemish, pores] = buildBreakdown(analyses);
    expect(blemish).toMatchObject({ type: 'blemish', severity: 2, regions: ['left_cheek', 'chin'] });
    expect(blemish!.details).toEqual([
      { key: 'pimple', regions: ['chin'] },
      { key: 'blackhead', regions: ['left_cheek'] },
      { key: 'red_mark', regions: ['left_cheek'] },
    ]);
    expect(pores).toMatchObject({ type: 'pores', regions: ['nose'], details: [] });
  });

  it('lists every finding of a region in the area table', () => {
    const rows = buildAreaRows(
      [
        front([
          { region: 'nose', type: 'shine_oiliness', severity: 2 },
          { region: 'nose', type: 'pores', severity: 1 },
        ]),
      ].map(usable),
    );
    expect(rows.find((r) => r.region === 'nose')!.items.map((i) => i.type)).toEqual([
      'shine_oiliness',
      'pores',
    ]);
  });

  it('gives every category a callout before a category gets a second one', () => {
    const regions = [
      'forehead',
      'left_cheek',
      'right_cheek',
      'nose',
      'chin',
      'perioral',
      'under_eye_left',
      'under_eye_right',
    ] as const;
    const found = buildKeyFindings(
      [
        front([
          ...regions.map((region) => ({ region, type: 'redness' as const, severity: 3 as const })),
          { region: 'nose', type: 'pores', severity: 1 },
          { region: 'chin', type: 'blemish', severity: 1 },
        ]),
      ].map(usable),
    );
    expect(found).toHaveLength(MAX_KEY_FINDINGS);
    expect(found.map((f) => f.type)).toEqual(expect.arrayContaining(['redness', 'pores', 'blemish']));
    expect(found.map((f) => f.n)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });

  it('drops a detail that does not belong to its category instead of failing the analysis', () => {
    const raw = makeObservation([{ region: 'chin', type: 'blemish', severity: 2 }]) as unknown as {
      regions: { observations: { details?: string[] }[] }[];
    };
    raw.regions[0]!.observations[0]!.details = ['pimple', 'pimple', 'sun_spot', 'made_up'];
    const parsed = ObservationSchema.parse(repairModelJson(raw));
    expect(parsed.regions[0]!.observations[0]!.details).toEqual(['pimple']);
  });

  it('pores never change the profile', () => {
    const signal = computePhotoSignal([front([{ region: 'nose', type: 'pores', severity: 3 }])]);
    expect(signal.raise).toBe(false);
    expect(signal.barrierFindings).toEqual([]);
  });
});
