import { readFileSync } from 'node:fs';

/**
 * Derives the region polygons in src/domain/regions.ts from the MediaPipe canonical face model
 * (tests/fixtures/canonical_face_model.obj, Apache-2.0, 468 vertices in centimetres; x negative is
 * the person's right, y up, z toward the camera). Each region selects vertices with simple geometric
 * bounds in the frontal view and takes their convex hull, ordered counter-clockwise.
 * Output is pasted into src/domain/regions.ts; tests/unit/regions.test.ts re-checks the result.
 *   npm run regions:derive
 */

export type V3 = [number, number, number];

export function loadCanonical(path = 'tests/fixtures/canonical_face_model.obj'): V3[] {
  return readFileSync(path, 'utf8')
    .split('\n')
    .filter((l) => l.startsWith('v '))
    .map((l) => l.trim().split(/\s+/).slice(1, 4).map(Number) as V3);
}

type Box = {
  x: [number, number];
  y: [number, number];
  zMin?: number;
  /** Vertices inside this box are left out (keeps a region off its neighbour). */
  exclude?: { x: [number, number]; y: [number, number] };
};

const SELECTORS: Record<string, Box> = {
  // Wider forehead (brows to hairline, temple to temple) and cheeks (face edge to nose side, cheekbone
  // to jaw), owner request 2026-11-26 (D085).
  forehead: { x: [-7.3, 7.3], y: [4.95, 8.4] },
  right_cheek: {
    x: [-7.0, -2.7],
    y: [-5.0, 0.95],
    exclude: { x: [-4.0, -2.0], y: [-9, -3.0] },
  },
  left_cheek: { x: [2.7, 7.0], y: [-5.0, 0.95], exclude: { x: [2.0, 4.0], y: [-9, -3.0] } },
  nose: { x: [-1.75, 1.75], y: [-2.05, 3.0], zMin: 4.6 },
  perioral: { x: [-3.0, 3.0], y: [-6.0, -2.25] },
  chin: { x: [-3.4, 3.4], y: [-9.5, -6.0] },
  under_eye_right: { x: [-4.4, -1.7], y: [0.75, 2.2] },
  under_eye_left: { x: [1.7, 4.4], y: [0.75, 2.2] },
};

function cross(o: number[], a: number[], b: number[]) {
  return (a[0]! - o[0]!) * (b[1]! - o[1]!) - (a[1]! - o[1]!) * (b[0]! - o[0]!);
}

/** Andrew's monotone chain on (x, y); returns vertex indices counter-clockwise. */
export function hull(v: V3[], idx: number[]): number[] {
  const pts = idx
    .map((i) => ({ i, p: [v[i]![0], v[i]![1]] }))
    .sort((a, b) => a.p[0]! - b.p[0]! || a.p[1]! - b.p[1]!);
  const lower: typeof pts = [];
  for (const q of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2]!.p, lower[lower.length - 1]!.p, q.p) <= 0)
      lower.pop();
    lower.push(q);
  }
  const upper: typeof pts = [];
  for (const q of [...pts].reverse()) {
    while (upper.length >= 2 && cross(upper[upper.length - 2]!.p, upper[upper.length - 1]!.p, q.p) <= 0)
      upper.pop();
    upper.push(q);
  }
  return [...lower.slice(0, -1), ...upper.slice(0, -1)].map((q) => q.i);
}

export function derive(v: V3[]): Record<string, number[]> {
  const out: Record<string, number[]> = {};
  for (const [name, b] of Object.entries(SELECTORS)) {
    const idx = v
      .map((p, i) => ({ p, i }))
      .filter(
        ({ p }) =>
          p[0] >= b.x[0] &&
          p[0] <= b.x[1] &&
          p[1] >= b.y[0] &&
          p[1] <= b.y[1] &&
          (b.zMin === undefined || p[2] >= b.zMin) &&
          !(
            b.exclude &&
            p[0] >= b.exclude.x[0] &&
            p[0] <= b.exclude.x[1] &&
            p[1] >= b.exclude.y[0] &&
            p[1] <= b.exclude.y[1]
          ),
      )
      .map(({ i }) => i);
    out[name] = hull(v, idx);
  }
  return out;
}

if (process.argv[1]?.includes('derive-regions')) {
  console.log(JSON.stringify(derive(loadCanonical())));
}
