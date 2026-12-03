import type { Box, ObservationType } from './observation';

/**
 * Localisation boxes for findings (D085). The model returns [ymin, xmin, ymax, xmax] on a 0..1000
 * grid of the analysed photo. These helpers keep only plausible boxes, so the overlay never draws a
 * marker that the model did not clearly place.
 */

export const BOX_GRID = 1000;
/** Smallest side kept (0.6 percent of the photo): smaller boxes are noise. */
export const MIN_BOX_SIDE = 6;
/** Largest area kept (20 percent of the photo): a bigger box is not a location. */
export const MAX_BOX_AREA = 0.2 * BOX_GRID * BOX_GRID;
/** Matches MAX_BOXES_PER_FINDING of the observation schema (a unit test keeps them equal). */
export const MAX_BOXES = 12;

/** Types that are not located on the face (nothing to point at). */
const UNLOCATED: readonly ObservationType[] = ['none', 'unclear'];

function iou(a: Box, b: Box): number {
  const y0 = Math.max(a[0], b[0]);
  const x0 = Math.max(a[1], b[1]);
  const y1 = Math.min(a[2], b[2]);
  const x1 = Math.min(a[3], b[3]);
  const inter = Math.max(0, y1 - y0) * Math.max(0, x1 - x0);
  const area = (q: Box) => (q[2] - q[0]) * (q[3] - q[1]);
  const union = area(a) + area(b) - inter;
  return union > 0 ? inter / union : 0;
}

/** Orders, clamps, size-filters, and de-duplicates boxes; returns at most MAX_BOXES. Pure. */
export function cleanBoxes(raw: readonly (readonly number[])[] | undefined, type: ObservationType): Box[] {
  if (!raw || UNLOCATED.includes(type)) return [];
  const out: Box[] = [];
  for (const b of raw) {
    if (b.length !== 4 || b.some((v) => !Number.isFinite(v))) continue;
    const c = (v: number) => Math.min(BOX_GRID, Math.max(0, Math.round(v)));
    const [ya, xa, yb, xb] = b.map(c) as [number, number, number, number];
    const box: Box = [Math.min(ya, yb), Math.min(xa, xb), Math.max(ya, yb), Math.max(xa, xb)];
    const h = box[2] - box[0];
    const w = box[3] - box[1];
    if (h < MIN_BOX_SIDE || w < MIN_BOX_SIDE || h * w > MAX_BOX_AREA) continue;
    if (out.some((o) => iou(o, box) > 0.6)) continue;
    out.push(box);
    if (out.length === MAX_BOXES) break;
  }
  return out;
}

/** Box centre on the displayed photo, in pixels. The displayed photo is mirrored when `mirrored`. */
export function boxToDisplay(
  b: Box,
  width: number,
  height: number,
  mirrored: boolean,
): { cx: number; cy: number; rx: number; ry: number } {
  const x0 = (b[1] / BOX_GRID) * width;
  const x1 = (b[3] / BOX_GRID) * width;
  const cxRaw = (x0 + x1) / 2;
  return {
    cx: mirrored ? width - cxRaw : cxRaw,
    cy: ((b[0] + b[2]) / 2 / BOX_GRID) * height,
    rx: (x1 - x0) / 2,
    ry: ((b[2] - b[0]) / 2 / BOX_GRID) * height,
  };
}
