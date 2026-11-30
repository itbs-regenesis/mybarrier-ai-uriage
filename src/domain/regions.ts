import type { Angle, RegionKey } from './observation';

/**
 * Region polygons as MediaPipe Face Landmarker indices (478-point model; indices 0 to 467 are the
 * face mesh shared with the canonical model). Derived once by scripts/derive-regions.ts from the
 * canonical face model (convex hull of the vertices inside simple frontal bounds) and verified
 * visually at 0 and plus or minus 35 degrees (docs/images/regions-*.png) and by tests/unit/regions.test.ts.
 * Left and right are the person's own sides.
 */
export const REGION_POLYGONS: Record<RegionKey, readonly number[]> = {
  // Wider forehead and cheeks since D085 (owner: annotations must cover the whole forehead and cheeks).
  forehead: [21, 105, 107, 336, 334, 251, 284, 332, 297, 338, 10, 109, 67, 103, 54],
  right_cheek: [177, 58, 214, 206, 36, 119, 117, 116],
  left_cheek: [266, 426, 434, 288, 401, 345, 346, 348],
  nose: [102, 64, 98, 97, 326, 327, 294, 331, 355, 465, 6, 245, 126],
  perioral: [206, 186, 43, 106, 182, 406, 335, 273, 410, 426],
  chin: [170, 149, 176, 148, 152, 377, 400, 378, 395, 431, 424, 313, 83, 204, 211],
  under_eye_right: [229, 119, 47, 121, 232, 26, 24],
  under_eye_left: [277, 348, 449, 254, 256, 452, 350],
};

/**
 * Regions drawn per angle. Side views draw only the regions that face the camera and keep most of
 * their frontal area at 25 to 45 degrees of yaw (see tests/unit/regions.test.ts).
 */
export const REGIONS_BY_ANGLE: Record<Angle, readonly RegionKey[]> = {
  front: [
    'forehead',
    'left_cheek',
    'right_cheek',
    'nose',
    'chin',
    'perioral',
    'under_eye_left',
    'under_eye_right',
  ],
  // A side photo also shows the forehead, nose, chin, and the skin around the mouth (D107); only the
  // far cheek and the far under-eye are hidden. A region still counts only when the model marks it visible.
  left: ['forehead', 'left_cheek', 'nose', 'chin', 'perioral', 'under_eye_left'],
  right: ['forehead', 'right_cheek', 'nose', 'chin', 'perioral', 'under_eye_right'],
};

export type Pt = { x: number; y: number };

/**
 * The MediaPipe mesh ends below the hairline, so the top of the forehead polygon is lifted along the
 * face's own vertical axis (glabella 9 to forehead top 10), which follows head tilt (D090). Only the
 * listed top vertices move, by `k` times that axis.
 */
export const REGION_LIFT: Partial<
  Record<RegionKey, { points: readonly number[]; from: number; to: number; k: number }>
> = {
  forehead: { points: [21, 54, 103, 67, 109, 10, 338, 297, 332, 284, 251], from: 9, to: 10, k: 0.22 },
};

/** Pixel polygon of a region from normalised landmarks (x by width, y by height). */
export function regionPolygon(
  landmarks: readonly Pt[],
  region: RegionKey,
  width: number,
  height: number,
): Pt[] | null {
  const lift = REGION_LIFT[region];
  let dx = 0;
  let dy = 0;
  if (lift) {
    const a = landmarks[lift.from];
    const b = landmarks[lift.to];
    if (!a || !b) return null;
    dx = (b.x - a.x) * lift.k;
    dy = (b.y - a.y) * lift.k;
  }
  const out: Pt[] = [];
  for (const i of REGION_POLYGONS[region]) {
    const p = landmarks[i];
    if (!p) return null;
    const up = lift?.points.includes(i);
    out.push({ x: (p.x + (up ? dx : 0)) * width, y: (p.y + (up ? dy : 0)) * height });
  }
  return out;
}

export function polygonArea(poly: readonly Pt[]): number {
  let a = 0;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i]!;
    const q = poly[(i + 1) % poly.length]!;
    a += p.x * q.y - q.x * p.y;
  }
  return Math.abs(a) / 2;
}

export function centroid(poly: readonly Pt[]): Pt {
  const n = poly.length || 1;
  return { x: poly.reduce((s, p) => s + p.x, 0) / n, y: poly.reduce((s, p) => s + p.y, 0) / n };
}

/** True when no two non-adjacent edges cross (the polygon is drawable as a clean shape). */
export function isSimplePolygon(poly: readonly Pt[]): boolean {
  const n = poly.length;
  const seg = (a: Pt, b: Pt, c: Pt, d: Pt) => {
    const o = (p: Pt, q: Pt, r: Pt) => Math.sign((q.y - p.y) * (r.x - q.x) - (q.x - p.x) * (r.y - q.y));
    return o(a, b, c) !== o(a, b, d) && o(c, d, a) !== o(c, d, b);
  };
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      if (Math.abs(i - j) <= 1 || (i === 0 && j === n - 1)) continue;
      if (seg(poly[i]!, poly[(i + 1) % n]!, poly[j]!, poly[(j + 1) % n]!)) return false;
    }
  }
  return true;
}
