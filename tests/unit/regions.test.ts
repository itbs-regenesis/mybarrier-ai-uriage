import { describe, expect, it } from 'vitest';
import {
  centroid,
  isSimplePolygon,
  polygonArea,
  REGION_POLYGONS,
  REGIONS_BY_ANGLE,
  regionPolygon,
} from '@/domain/regions';
import { REGIONS, type RegionKey } from '@/domain/observation';
import { headPose, yawIssue, evaluateQuality } from '@/domain/quality';
import { buildAreaRows, buildKeyFindings } from '@/domain/findings';
import { layoutCallouts } from '@/lib/overlay';
import { derive, loadCanonical } from '../../scripts/derive-regions';
import { syntheticLandmarks } from '../support/canonical';
import { makeObservation } from './fixtures';

const W = 960;
const H = 1280;
const poly = (lm: ReturnType<typeof syntheticLandmarks>, r: RegionKey) => regionPolygon(lm, r, W, H)!;

describe('region polygons', () => {
  const front = syntheticLandmarks(0, W, H);
  const c = (r: RegionKey) => centroid(poly(front, r));

  it('match the derivation from the canonical model', () => {
    expect(derive(loadCanonical())).toEqual(
      Object.fromEntries(Object.entries(REGION_POLYGONS).map(([k, v]) => [k, [...v]])),
    );
  });

  it('cover all eight regions with valid, simple polygons in the frontal view', () => {
    for (const r of REGIONS) {
      const p = poly(front, r);
      expect(p.length, r).toBeGreaterThanOrEqual(5);
      expect(isSimplePolygon(p), r).toBe(true);
      expect(polygonArea(p), r).toBeGreaterThan(W * H * 0.002);
    }
  });

  it('sit at anatomically sensible places (unmirrored image: the person’s left is on the image right)', () => {
    const brow = front[105]!.y * H;
    const noseTip = front[1]!.y * H;
    const mouth = front[13]!.y * H;
    expect(c('forehead').y).toBeLessThan(brow);
    expect(c('left_cheek').x).toBeGreaterThan(W / 2);
    expect(c('right_cheek').x).toBeLessThan(W / 2);
    expect(c('under_eye_left').x).toBeGreaterThan(W / 2);
    expect(c('under_eye_left').y).toBeLessThan(c('left_cheek').y);
    expect(Math.abs(c('nose').x - W / 2)).toBeLessThan(2);
    expect(c('nose').y).toBeLessThan(noseTip + 5);
    expect(c('perioral').y).toBeGreaterThan(noseTip);
    expect(Math.abs(c('perioral').y - mouth)).toBeLessThan(H * 0.05);
    expect(c('chin').y).toBeGreaterThan(c('perioral').y);
  });

  it('side views keep the regions they draw clearly visible (at least 55 percent of frontal area at 35 degrees)', () => {
    for (const [angle, yaw] of [
      ['left', 35],
      ['right', -35],
    ] as const) {
      const side = syntheticLandmarks(yaw, W, H);
      for (const r of REGIONS_BY_ANGLE[angle]) {
        const ratio = polygonArea(poly(side, r)) / polygonArea(poly(front, r));
        expect(ratio, `${angle} ${r}`).toBeGreaterThan(0.55);
      }
      // The far cheek is strongly foreshortened, which is why it is not drawn.
      const far: RegionKey = angle === 'left' ? 'right_cheek' : 'left_cheek';
      expect(polygonArea(poly(side, far)) / polygonArea(poly(front, far))).toBeLessThan(0.55);
    }
  });
});

describe('head pose from landmarks', () => {
  it('recovers yaw sign and magnitude, and roll', () => {
    for (const yaw of [-40, -20, 0, 20, 40]) {
      const p = headPose(syntheticLandmarks(yaw, W, H), W, H);
      expect(p.yaw).toBeCloseTo(yaw, 0);
      expect(Math.abs(p.roll)).toBeLessThan(1);
    }
    expect(headPose(syntheticLandmarks(0, W, H, 0.55, 15), W, H).roll).toBeCloseTo(15, 0);
  });

  it('checks the target angle: left shows the left cheek (positive yaw)', () => {
    expect(yawIssue('front', 5)).toBeNull();
    expect(yawIssue('front', 15)).toBe('look_straight');
    expect(yawIssue('left', 35)).toBeNull();
    expect(yawIssue('left', -35)).toBe('turn_more');
    expect(yawIssue('right', -35)).toBeNull();
    expect(yawIssue('right', -60)).toBe('turn_less');
  });
});

describe('quality gate', () => {
  function frame(fill: (x: number, y: number) => [number, number, number], w = 240, h = 320) {
    const rgba = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const [r, g, b] = fill(x, y);
        const i = (y * w + x) * 4;
        rgba[i] = r;
        rgba[i + 1] = g;
        rgba[i + 2] = b;
        rgba[i + 3] = 255;
      }
    return { rgba, width: w, height: h };
  }
  // Skin-like texture with noise: passes luma, sharpness, colour and filter checks.
  const textured = frame((x, y) => {
    const n = ((x * 7919 + y * 104729) % 23) - 11;
    return [190 + n, 150 + n, 125 + n];
  });

  it('passes a centred, frontal, well-lit, textured face', () => {
    const r = evaluateQuality({ angle: 'front', faces: [syntheticLandmarks(0, 240, 320)], ...textured });
    expect(r.issues).toEqual([]);
    expect(r.passed).toBe(true);
  });

  it('reports each problem', () => {
    const lm = syntheticLandmarks(0, 240, 320);
    expect(evaluateQuality({ angle: 'front', faces: [], ...textured }).issues).toEqual(['no_face']);
    expect(evaluateQuality({ angle: 'front', faces: [lm, lm], ...textured }).issues).toEqual([
      'multiple_faces',
    ]);
    const dark = frame((x, y) => [30 + ((x + y) % 9), 22, 20]);
    expect(evaluateQuality({ angle: 'front', faces: [lm], ...dark }).issues).toContain('too_dark');
    const flat = frame(() => [190, 150, 125]);
    expect(evaluateQuality({ angle: 'front', faces: [lm], ...flat }).issues).toContain('blurry');
    const blue = frame((x, y) => [120 + ((x * 3 + y) % 13), 140, 190]);
    expect(evaluateQuality({ angle: 'front', faces: [lm], ...blue }).issues).toContain('color_cast');
    expect(evaluateQuality({ angle: 'left', faces: [lm], ...textured }).issues).toContain('turn_more');
    expect(
      evaluateQuality({ angle: 'front', faces: [syntheticLandmarks(0, 240, 320, 0.15)], ...textured }).issues,
    ).toContain('too_far');
  });
});

describe('key findings and callouts', () => {
  const analyses = [
    {
      angle: 'front' as const,
      usable: true,
      observation: makeObservation([
        { region: 'left_cheek', type: 'redness', severity: 3 },
        { region: 'chin', type: 'flaking', severity: 2 },
        { region: 'nose', type: 'shine_oiliness', severity: 1 },
        { region: 'forehead', type: 'none', severity: 0 },
        { region: 'perioral', type: 'redness', severity: 2, confidence: 0.3 },
      ]),
    },
    {
      angle: 'left' as const,
      usable: true,
      observation: makeObservation([{ region: 'left_cheek', type: 'redness', severity: 2 }]),
    },
    {
      angle: 'right' as const,
      usable: false,
      observation: makeObservation([{ region: 'right_cheek', type: 'redness', severity: 3 }]),
    },
  ];

  it('numbers findings by severity, skips unusable photos and low confidence, and dedupes per region and type', () => {
    const f = buildKeyFindings(analyses);
    expect(f.map((x) => [x.n, x.region, x.type, x.angle])).toEqual([
      [1, 'left_cheek', 'redness', 'front'],
      [2, 'chin', 'flaking', 'front'],
      [3, 'nose', 'shine_oiliness', 'front'],
    ]);
    // The left cheek redness is also seen in the left view, so that photo shows callout 1 too.
    expect(f[0]!.angles).toEqual(['front', 'left']);
    expect(f[1]!.angles).toEqual(['front']);
  });

  it('area rows: one per region, unclear for low confidence, null when not seen, with confidence and note', () => {
    const rows = buildAreaRows(analyses);
    expect(rows).toHaveLength(8);
    expect(rows.find((r) => r.region === 'left_cheek')).toMatchObject({
      type: 'redness',
      severity: 3,
      confidence: 0.85,
    });
    expect(rows.find((r) => r.region === 'left_cheek')!.note.length).toBeGreaterThan(0);
    expect(rows.find((r) => r.region === 'forehead')).toMatchObject({ type: 'none', severity: 0 });
    expect(rows.find((r) => r.region === 'perioral')).toMatchObject({
      type: 'unclear',
      severity: 'unclear',
      confidence: null,
    });
    expect(rows.find((r) => r.region === 'under_eye_right')).toEqual({
      region: 'under_eye_right',
      type: null,
      severity: null,
      confidence: null,
      note: '',
      items: [],
    });
  });

  it('places callouts on the correct side without overlapping', () => {
    const lm = syntheticLandmarks(0, W, H);
    const callouts = layoutCallouts({
      width: W,
      height: H,
      angle: 'front',
      landmarks: lm,
      findings: buildKeyFindings(analyses),
    });
    expect(callouts.find((c) => c.n === 1)!.side).toBe('right'); // the person's left cheek is on the image right
    const right = callouts.filter((c) => c.side === 'right').sort((a, b) => a.badge.y - b.badge.y);
    for (let i = 1; i < right.length; i++)
      expect(right[i]!.badge.y - right[i - 1]!.badge.y).toBeGreaterThan(40);
  });
});
