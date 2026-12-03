import { OBSERVATION_DETAILS, OBSERVATION_TYPES } from '@/domain/taxonomy';
import { MAX_BOXES_PER_FINDING } from '@/domain/observation';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { centroid, polygonArea, regionPolygon } from '@/domain/regions';
import { boxToDisplay, cleanBoxes, MAX_BOXES } from '@/domain/spots';
import { ObservationSchema, observationJsonSchema, type Box } from '@/domain/observation';
import type { Finding } from '@/domain/findings';
import { findingMarkers, simulatedMarkerCount } from '@/lib/overlay';
import { validateModelOutput } from '@/server/ai/pipeline';
import { mockVariedObservation } from '@/server/ai/mock';
import { PROMPT_VERSION } from '@/server/ai/provider';
import { recommend } from '@/domain/recommendation';
import { syntheticLandmarks } from '../support/canonical';

const W = 960;
const H = 1280;

const finding = (over: Partial<Finding> = {}): Finding => ({
  n: 1,
  angle: 'front',
  angles: ['front'],
  region: 'left_cheek',
  type: 'blemish',
  severity: 2,
  confidence: 0.8,
  note: '',
  details: [],
  boxes: {},
  ...over,
});

describe('location boxes (D085)', () => {
  it('cleans boxes: order, clamp, size limits, duplicates, cap', () => {
    expect(cleanBoxes([[520, 610, 500, 590]], 'blemish')).toEqual([[500, 590, 520, 610]]);
    expect(cleanBoxes([[-20, 10, 40, 1200]], 'redness')).toEqual([[0, 10, 40, 1000]]);
    // Too small and too large boxes are not locations.
    expect(cleanBoxes([[100, 100, 103, 140]], 'blemish')).toEqual([]);
    expect(cleanBoxes([[0, 0, 900, 900]], 'redness')).toEqual([]);
    // Near-duplicates collapse.
    expect(
      cleanBoxes(
        [
          [100, 100, 140, 140],
          [102, 101, 141, 142],
        ],
        'blemish',
      ),
    ).toHaveLength(1);
    // Nothing to point at for none or unclear.
    expect(cleanBoxes([[100, 100, 140, 140]], 'none')).toEqual([]);
    const many = Array.from({ length: 12 }, (_, i) => [i * 60, 10, i * 60 + 30, 40]);
    expect(cleanBoxes(many, 'blemish')).toHaveLength(MAX_BOXES);
  });

  it('maps a box to the mirrored display photo', () => {
    const b: Box = [500, 100, 600, 200];
    const plain = boxToDisplay(b, 1000, 1000, false);
    const mirrored = boxToDisplay(b, 1000, 1000, true);
    expect(plain).toMatchObject({ cx: 150, cy: 550, rx: 50, ry: 50 });
    expect(mirrored.cx).toBe(850);
  });

  it('the validator keeps clean boxes on findings and the JSON schema asks for them', () => {
    const raw = {
      photo_quality: { usable: true, issues: [], confidence: 0.9 },
      regions: [
        {
          region: 'chin',
          visible: true,
          observations: [
            {
              type: 'blemish',
              severity: 2,
              confidence: 0.8,
              boxes: [
                [820, 480, 800, 460],
                [0, 0, 2, 2],
              ],
            },
          ],
          note_id: 'Tampak beberapa titik kecil.',
        },
      ],
      overall: { summary_id: 'Tampak beberapa titik kecil di dagu.', confidence: 0.8 },
    };
    const v = validateModelOutput(JSON.stringify(raw));
    expect(v.ok).toBe(true);
    if (!v.ok) return;
    const chin = v.observation.regions.find((r) => r.region === 'chin')!;
    expect(chin.observations[0]!.boxes).toEqual([[800, 460, 820, 480]]);
    expect(JSON.stringify(observationJsonSchema())).toContain('"boxes"');
  });

  it('prompt v8 is the active prompt, explains the locations, bans diagnostic words, and asks for every instance', () => {
    expect(PROMPT_VERSION).toBe('skin_observation.v8');
    const text = readFileSync(`prompts/${PROMPT_VERSION}.md`, 'utf8');
    expect(text).toContain('[ymin, xmin, ymax, xmax]');
    expect(text).toContain('LOCATIONS');
    expect(text).toContain('Words never to use');
    expect(text).toContain('Report EVERY visible instance');
    expect(text).toContain('examine the near cheek');
  });

  it('prompt v7 separates active blemishes from marks and checks every type per region (D114)', () => {
    const text = readFileSync(`prompts/${PROMPT_VERSION}.md`, 'utf8');
    expect(text).toContain('SPOT DECISION');
    expect(text).toContain('choose "blemish"');
    expect(text).toContain('has no red or pink tone at all');
    expect(text).toContain('CHECKLIST');
    expect(text).toContain('FINAL CHECK');
    expect(text).toContain('also report "redness"');
    expect(text).toContain('Up to 12 boxes per observation');
    // Diagnostic words stay banned in the customer text, and no dash punctuation slipped in.
    expect(text).toContain('jerawat, acne');
    expect(text).not.toMatch(/[–—]/);
  });

  it('prompt v8 asks for pores and names every detail key of every category (D118)', () => {
    const text = readFileSync(`prompts/${PROMPT_VERSION}.md`, 'utf8');
    expect(text).toContain('PORES');
    expect(text).toContain('8. pores');
    for (const type of OBSERVATION_TYPES) expect(text).toContain(type);
    for (const detail of OBSERVATION_DETAILS) expect(text).toContain(`"${detail}"`);
  });

  it('keeps as many boxes as the schema allows', () => {
    expect(MAX_BOXES).toBe(MAX_BOXES_PER_FINDING);
  });
});

describe('evidence markers on the photo', () => {
  const lm = syntheticLandmarks(0, W, H);
  const base = { width: W, height: H, angle: 'front' as const, landmarks: lm, findings: [] };

  /** A 0..1000 box around a display point, as the model would return it on the unmirrored photo. */
  const boxAt = (x: number, y: number, mirrored: boolean): Box => {
    const ux = mirrored ? W - x : x;
    const bx = (ux / W) * 1000;
    const by = (y / H) * 1000;
    return [Math.round(by - 12), Math.round(bx - 12), Math.round(by + 12), Math.round(bx + 12)];
  };

  it('keeps every box on the face skin, one marker each, and drops a box off the face (D102)', () => {
    const cheek = centroid(regionPolygon(lm, 'left_cheek', W, H)!);
    const chin = centroid(regionPolygon(lm, 'chin', W, H)!);
    const f = finding({
      boxes: {
        front: [boxAt(cheek.x, cheek.y, false), boxAt(chin.x, chin.y, false), boxAt(8, 8, false)],
      },
    });
    const marks = findingMarkers({ ...base, mirrored: false }, f);
    expect(marks).toHaveLength(2);
    expect(Math.abs(marks[0]!.cx - cheek.x)).toBeLessThan(3);
    expect(Math.abs(marks[1]!.cx - chin.x)).toBeLessThan(3);
  });

  it('draws no invented markers outside simulation mode', () => {
    expect(findingMarkers({ ...base, mirrored: false }, finding())).toEqual([]);
  });

  it('simulation places illustrative markers inside the region, deterministically', () => {
    const f = finding({ severity: 3 });
    const a = findingMarkers({ ...base, simulated: true }, f);
    const b = findingMarkers({ ...base, simulated: true }, f);
    expect(a).toEqual(b);
    expect(a).toHaveLength(simulatedMarkerCount(3));
  });

  it('the forehead and cheeks are much wider than before D085', () => {
    const area = (idx: readonly number[]) =>
      polygonArea(idx.map((i) => ({ x: lm[i]!.x * W, y: lm[i]!.y * H })));
    const now = (r: 'forehead' | 'left_cheek' | 'right_cheek') => polygonArea(regionPolygon(lm, r, W, H)!);
    // Polygons before D085.
    expect(now('forehead')).toBeGreaterThan(1.5 * area([103, 104, 333, 332, 297, 338, 10, 109, 67]));
    expect(now('left_cheek')).toBeGreaterThan(1.5 * area([266, 426, 427, 376, 280, 330]));
    expect(now('right_cheek')).toBeGreaterThan(1.5 * area([147, 207, 206, 36, 101, 50]));
  });
});

describe('mock simulation varies by photo (D085)', () => {
  it('different photos give different, schema-valid findings', () => {
    const seen = new Set<string>();
    for (let seed = 1; seed <= 12; seed++) {
      const o = mockVariedObservation('front', seed * 2654435761);
      expect(ObservationSchema.safeParse(o).success).toBe(true);
      const found = o.regions.flatMap((r) =>
        r.observations.filter((x) => x.severity > 0).map((x) => `${r.region}:${x.type}:${x.severity}`),
      );
      expect(found.length).toBeGreaterThanOrEqual(2);
      seen.add(found.sort().join('|'));
    }
    expect(seen.size).toBeGreaterThan(8);
  });

  it('is stable for the same photo', () => {
    expect(mockVariedObservation('left', 42)).toEqual(mockVariedObservation('left', 42));
  });
});

describe('live Gemini findings (D088, D089)', () => {
  it('sends a schema without numeric or length bounds (Gemini refused it as "too many states")', () => {
    const js = JSON.stringify(observationJsonSchema());
    for (const k of ['minimum', 'maximum', 'minItems', 'maxItems', 'minLength', 'maxLength'])
      expect(js, k).not.toContain(`"${k}"`);
    expect(js).toContain('"boxes"');
    expect(js).toContain('"under_eye_left"');
  });

  it('repairs lengths but still rejects out-of-range severities', () => {
    const ok = {
      photo_quality: { usable: true, issues: [], confidence: 0.9 },
      regions: [
        {
          region: 'forehead',
          visible: true,
          observations: [
            {
              type: 'blemish',
              severity: 1,
              confidence: 0.9,
              boxes: [
                [1, 2, 3],
                [100, 100, 140, 1300],
              ],
            },
          ],
          note_id: 'x'.repeat(400),
        },
      ],
      overall: { summary_id: 'Tampak beberapa titik kecil.', confidence: 0.9 },
    };
    const v = validateModelOutput(JSON.stringify(ok));
    expect(v.ok).toBe(true);
    if (v.ok) {
      const f = v.observation.regions.find((r) => r.region === 'forehead')!;
      expect(f.observations[0]!.boxes).toEqual([[100, 100, 140, 1000]]);
    }
    const bad = structuredClone(ok);
    bad.regions[0]!.observations[0]!.severity = 7;
    expect(validateModelOutput(JSON.stringify(bad))).toEqual({ ok: false, reason: 'schema' });
  });

  it('a photo finding sets the priority product but keeps the routine (no more single-product results)', () => {
    const lists = new Set<string>();
    for (const p of ['stable', 'stressed', 'fragile'] as const)
      for (const c of ['barrier', 'blemish', 'darkspot', 'dry'] as const)
        for (const f of [null, 'redness', 'flakes'] as const)
          for (const q2 of [0, 3]) {
            const r = recommend(p, c, { q2Score: q2, q3Score: 0, photoFinding: f });
            expect(r.keys.length, `${p} ${c} ${f}`).toBe(3);
            lists.add(r.keys.join(','));
          }
    expect(lists.size).toBeGreaterThanOrEqual(15);
  });
});
