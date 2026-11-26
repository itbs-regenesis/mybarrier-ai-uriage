import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { computePhotoSignal, deriveFinding } from '@/domain/photoSignal';
import { fuseWithPhoto } from '@/domain/fusion';
import { computeResult } from '@/domain/result';
import { PROFILES } from '@/domain/questionnaire';
import { PRODUCT_KEYS } from '@/domain/recommendation';
import { front, side } from './fixtures';

const ALL_ACTIVE = new Set<string>(PRODUCT_KEYS);

describe('computePhotoSignal', () => {
  it('is unavailable without photos', () => {
    const s = computePhotoSignal([]);
    expect(s).toMatchObject({ available: false, used: false, reason: 'no_photo', finding: null });
  });

  it('ignores everything when the front photo failed the client quality gate', () => {
    const s = computePhotoSignal([
      front([{ region: 'left_cheek', type: 'redness', severity: 3 }], { client: false }),
    ]);
    expect(s).toMatchObject({ used: false, reason: 'front_unusable', raise: false, finding: 'unclear' });
  });

  it('ignores everything when the model marks the front photo unusable', () => {
    const s = computePhotoSignal([
      front([{ region: 'left_cheek', type: 'redness', severity: 3 }], { usable: false }),
    ]);
    expect(s.used).toBe(false);
  });

  it('ignores low confidence (threshold 0.6)', () => {
    expect(
      computePhotoSignal([front([{ region: 'nose', type: 'redness', severity: 3 }], { overall: 0.59 })])
        .reason,
    ).toBe('low_confidence');
    expect(
      computePhotoSignal([
        front([{ region: 'nose', type: 'redness', severity: 3 }], { quality: 0.6, overall: 0.6 }),
      ]).used,
    ).toBe(true);
  });

  it('ignores the photo when only side views exist', () => {
    const s = computePhotoSignal([side('left', [{ region: 'left_cheek', type: 'flaking', severity: 3 }])]);
    expect(s.reason).toBe('front_missing');
    expect(s.used).toBe(false);
  });

  it('raises when two regions reach severity 2, or one region reaches 3', () => {
    expect(
      computePhotoSignal([
        front([
          { region: 'left_cheek', type: 'redness', severity: 2 },
          { region: 'right_cheek', type: 'flaking', severity: 2 },
        ]),
      ]).raise,
    ).toBe(true);
    expect(
      computePhotoSignal([front([{ region: 'chin', type: 'dryness_texture', severity: 3 }])]).raise,
    ).toBe(true);
    expect(computePhotoSignal([front([{ region: 'chin', type: 'redness', severity: 2 }])]).raise).toBe(false);
  });

  it('does not count non-barrier types, invisible regions, or low-confidence observations', () => {
    const s = computePhotoSignal([
      front([
        { region: 'nose', type: 'shine_oiliness', severity: 3 },
        { region: 'chin', type: 'blemish', severity: 3 },
        { region: 'forehead', type: 'redness', severity: 3, visible: false },
        { region: 'left_cheek', type: 'redness', severity: 3, confidence: 0.4 },
      ]),
    ]);
    expect(s.used).toBe(true);
    expect(s.raise).toBe(false);
    expect(s.finding).toBe('none');
  });

  it('combines usable side views and keeps the strongest observation per region', () => {
    const s = computePhotoSignal([
      front([{ region: 'left_cheek', type: 'redness', severity: 1 }]),
      side('left', [{ region: 'left_cheek', type: 'redness', severity: 2 }]),
      side('right', [{ region: 'right_cheek', type: 'redness', severity: 2 }], { usable: false }),
    ]);
    expect(s.anglesUsed).toEqual(['front', 'left']);
    expect(s.barrierFindings).toEqual([
      { region: 'left_cheek', type: 'redness', severity: 2, confidence: 0.85 },
    ]);
  });

  it('suggests a doctor for severity 3 redness or flaking', () => {
    expect(
      computePhotoSignal([front([{ region: 'chin', type: 'flaking', severity: 3 }])]).doctorSuggested,
    ).toBe(true);
    expect(
      computePhotoSignal([front([{ region: 'chin', type: 'dryness_texture', severity: 3 }])]).doctorSuggested,
    ).toBe(false);
  });
});

describe('deriveFinding (prototype single finding)', () => {
  it('needs severity 2 and prefers the higher severity, then the larger sum, then redness', () => {
    expect(deriveFinding([{ region: 'chin', type: 'redness', severity: 1, confidence: 0.9 }])).toBe('none');
    expect(deriveFinding([{ region: 'chin', type: 'flaking', severity: 2, confidence: 0.9 }])).toBe('flakes');
    expect(
      deriveFinding([
        { region: 'chin', type: 'flaking', severity: 3, confidence: 0.9 },
        { region: 'nose', type: 'redness', severity: 2, confidence: 0.9 },
      ]),
    ).toBe('flakes');
    expect(
      deriveFinding([
        { region: 'chin', type: 'flaking', severity: 2, confidence: 0.9 },
        { region: 'nose', type: 'redness', severity: 2, confidence: 0.9 },
        { region: 'forehead', type: 'redness', severity: 1, confidence: 0.9 },
      ]),
    ).toBe('redness');
    expect(
      deriveFinding([
        { region: 'chin', type: 'flaking', severity: 2, confidence: 0.9 },
        { region: 'nose', type: 'redness', severity: 2, confidence: 0.9 },
      ]),
    ).toBe('redness');
  });
});

describe('fuseWithPhoto', () => {
  const raising = computePhotoSignal([front([{ region: 'chin', type: 'redness', severity: 3 }])]);
  const neutral = computePhotoSignal([front([{ region: 'chin', type: 'redness', severity: 1 }])]);
  const unusable = computePhotoSignal([
    front([{ region: 'chin', type: 'redness', severity: 3 }], { usable: false }),
  ]);

  it('raises by exactly one level', () => {
    expect(fuseWithPhoto('stable', raising)).toEqual({
      finalProfile: 'stressed',
      basis: 'questionnaire_and_photo',
      raisedByPhoto: true,
    });
    expect(fuseWithPhoto('stressed', raising).finalProfile).toBe('fragile');
    expect(fuseWithPhoto('fragile', raising)).toEqual({
      finalProfile: 'fragile',
      basis: 'questionnaire_and_photo',
      raisedByPhoto: false,
    });
  });

  it('keeps the questionnaire profile when the photo is neutral, missing, or unusable', () => {
    expect(fuseWithPhoto('stressed', neutral)).toEqual({
      finalProfile: 'stressed',
      basis: 'questionnaire_and_photo',
      raisedByPhoto: false,
    });
    expect(fuseWithPhoto('stressed', null).basis).toBe('questionnaire');
    expect(fuseWithPhoto('stable', unusable)).toEqual({
      finalProfile: 'stable',
      basis: 'questionnaire',
      raisedByPhoto: false,
    });
  });

  it('property: never lowers and never raises more than one level', () => {
    const order = { stable: 0, stressed: 1, fragile: 2 } as const;
    const obsArb = fc.array(
      fc.record({
        region: fc.constantFrom(
          'forehead',
          'left_cheek',
          'right_cheek',
          'nose',
          'chin',
          'perioral',
        ) as fc.Arbitrary<'forehead'>,
        type: fc.constantFrom(
          'redness',
          'flaking',
          'dryness_texture',
          'blemish',
          'none',
          'unclear',
        ) as fc.Arbitrary<'redness'>,
        severity: fc.constantFrom(0, 1, 2, 3) as fc.Arbitrary<0 | 1 | 2 | 3>,
        confidence: fc.double({ min: 0, max: 1, noNaN: true }),
      }),
      { maxLength: 10 },
    );
    fc.assert(
      fc.property(
        fc.constantFrom(...PROFILES),
        obsArb,
        fc.boolean(),
        fc.double({ min: 0, max: 1, noNaN: true }),
        (p, obs, usable, conf) => {
          const s = computePhotoSignal([front(obs, { usable, overall: conf, quality: conf })]);
          const f = fuseWithPhoto(p, s);
          const d = order[f.finalProfile] - order[p];
          return d >= 0 && d <= 1 && (s.used || d === 0);
        },
      ),
      { numRuns: 2000 },
    );
  });
});

describe('computeResult', () => {
  it('produces a questionnaire-only result', () => {
    const r = computeResult({ answers: [1, 1, 1, 1, 1, 0], analyses: [], activeProducts: ALL_ACTIVE });
    expect(r).toMatchObject({
      scoringVersion: '2.0.0',
      questionnaireScore: 5,
      questionnaireProfile: 'stressed',
      finalProfile: 'stressed',
      basis: 'questionnaire',
      recommendation: { keys: ['thermal', 'serum', 'gel'], variant: 'barrier_stressed' },
      doctorSuggested: false,
    });
  });

  it('uses the fused profile for recommendations and applies the prototype photo override', () => {
    const r = computeResult({
      answers: [0, 0, 0, 0, 0, 3],
      analyses: [front([{ region: 'chin', type: 'flaking', severity: 3 }])],
      activeProducts: ALL_ACTIVE,
    });
    expect(r.questionnaireProfile).toBe('stable');
    expect(r.finalProfile).toBe('stressed');
    expect(r.photo.finding).toBe('flakes');
    expect(r.recommendation).toEqual({
      keys: ['xemose', 'thermal', 'gel'],
      variant: 'photo_override',
      baseVariant: 'dry',
    });
  });

  it('drops inactive products and never substitutes', () => {
    const active = new Set(PRODUCT_KEYS.filter((k) => k !== 'serum'));
    const r = computeResult({ answers: [1, 1, 1, 1, 1, 0], analyses: [], activeProducts: active });
    expect(r.recommendation.keys).toEqual(['thermal', 'gel']);
  });

  it('shows the doctor notice for a positive safety answer or a Fragile result with severe redness', () => {
    expect(
      computeResult({
        answers: [0, 0, 0, 0, 0, 0],
        safetyPositive: true,
        analyses: [],
        activeProducts: ALL_ACTIVE,
      }).doctorSuggested,
    ).toBe(true);
    const severe = computeResult({
      answers: [3, 3, 3, 1, 0, 0],
      analyses: [front([{ region: 'left_cheek', type: 'redness', severity: 3 }])],
      activeProducts: ALL_ACTIVE,
    });
    expect(severe.finalProfile).toBe('fragile');
    expect(severe.doctorSuggested).toBe(true);
  });

  it('a positive safety answer never changes the score or profile', () => {
    const a = computeResult({
      answers: [2, 1, 0, 0, 0, 1],
      safetyPositive: true,
      analyses: [],
      activeProducts: ALL_ACTIVE,
    });
    const b = computeResult({
      answers: [2, 1, 0, 0, 0, 1],
      safetyPositive: false,
      analyses: [],
      activeProducts: ALL_ACTIVE,
    });
    expect(a.finalProfile).toBe(b.finalProfile);
    expect(a.questionnaireScore).toBe(b.questionnaireScore);
  });
});
