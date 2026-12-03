import type { Angle, ObservationType, RegionKey } from '@/domain/taxonomy';
import type { Finding } from '@/domain/findings';
import { centroid, REGIONS_BY_ANGLE, regionPolygon, type Pt } from '@/domain/regions';
import { boxToDisplay } from '@/domain/spots';

/**
 * Deterministic overlay renderer (prompt 8.5, bolder after owner feedback, D073). Draws region
 * polygons, leader lines, numbered badges, and short labels on a transparent canvas laid over the
 * UNMODIFIED photo. Geometry comes only from MediaPipe landmarks; nothing is invented.
 */

export const SEVERITY_STYLE: Record<number, { fill: string; stroke: string; badge: string }> = {
  1: { fill: 'rgba(242,181,68,0.38)', stroke: '#E0A11B', badge: '#C98A12' },
  2: { fill: 'rgba(230,126,34,0.45)', stroke: '#E67E22', badge: '#D2691E' },
  3: { fill: 'rgba(214,69,69,0.5)', stroke: '#D64545', badge: '#C0392B' },
};

export type OverlayInput = {
  width: number;
  height: number;
  angle: Angle;
  /** Landmarks in the coordinates of the displayed image (mirrored when the photo is mirrored). */
  landmarks: readonly Pt[];
  findings: readonly Finding[];
  /** Short label drawn next to each badge, for example "Kemerahan · Tinggi". */
  labelFor?: (f: Finding) => string;
  /** The displayed photo is mirrored (selfie view); boxes come from the unmirrored photo. */
  mirrored?: boolean;
  /**
   * Mock provider (no real locations): place clearly illustrative markers inside the region so the
   * annotation style can be reviewed. The result page labels the whole analysis as a simulation.
   */
  simulated?: boolean;
};

/** How each finding type is marked on the photo (D085). Spots get a ring, patches a soft area. */
export const TYPE_MARK: Record<ObservationType, { color: string; kind: 'spot' | 'patch' }> = {
  blemish: { color: '#D81B60', kind: 'spot' },
  dark_spot: { color: '#8D5524', kind: 'spot' },
  redness: { color: '#E53935', kind: 'patch' },
  flaking: { color: '#F29F05', kind: 'patch' },
  dryness_texture: { color: '#E0A03A', kind: 'patch' },
  shine_oiliness: { color: '#1FA2D6', kind: 'patch' },
  dullness: { color: '#7E8A97', kind: 'patch' },
  pores: { color: '#00897B', kind: 'patch' },
  none: { color: '#7E8A97', kind: 'patch' },
  unclear: { color: '#7E8A97', kind: 'patch' },
};

export type Marker = { cx: number; cy: number; rx: number; ry: number };

/**
 * Each face area has its own colour, drawn as a light hatching with a coloured outline, so the areas
 * are easy to tell apart (owner request 2026-11-26, D090). Severity stays on the numbered badges and
 * the finding type on the markers.
 */
export const REGION_COLOR: Record<RegionKey, string> = {
  forehead: '#F2B705',
  left_cheek: '#E85D8E',
  right_cheek: '#E85D8E',
  under_eye_left: '#8E5CC7',
  under_eye_right: '#8E5CC7',
  nose: '#17A5A0',
  perioral: '#F07B1F',
  chin: '#2F7DE1',
};

function hatch(
  ctx: CanvasRenderingContext2D,
  poly: readonly Pt[],
  color: string,
  lw: number,
  strong: boolean,
) {
  const xs = poly.map((p) => p.x);
  const ys = poly.map((p) => p.y);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const step = Math.max(7, lw * 4.2);
  ctx.save();
  path(ctx, poly);
  ctx.clip();
  ctx.fillStyle = `${color}${strong ? '2E' : '1A'}`;
  ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
  ctx.beginPath();
  for (let d = x0 - (y1 - y0); d < x1; d += step) {
    ctx.moveTo(d, y1);
    ctx.lineTo(d + (y1 - y0), y0);
  }
  ctx.lineWidth = Math.max(1, lw * 0.55);
  ctx.strokeStyle = `${color}${strong ? '8C' : '59'}`;
  ctx.stroke();
  ctx.restore();
}

function inside(pt: Pt, poly: readonly Pt[]): boolean {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]!;
    const b = poly[j]!;
    if (a.y > pt.y !== b.y > pt.y && pt.x < ((b.x - a.x) * (pt.y - a.y)) / (b.y - a.y) + a.x) hit = !hit;
  }
  return hit;
}

function grow(poly: readonly Pt[], k: number): Pt[] {
  const c = centroid(poly);
  return poly.map((p) => ({ x: c.x + (p.x - c.x) * k, y: c.y + (p.y - c.y) * k }));
}

/** Illustrative marker count for a simulated finding (shown only in simulation mode). */
export function simulatedMarkerCount(severity: number): number {
  return 1 + Math.max(1, Math.min(3, severity));
}

/**
 * Markers of one finding on one angle, in display pixels: one per box, so every spot the model located
 * gets its own marker and leader line (D102). A box is kept when its centre lies on the assessed face
 * skin, that is inside any region of this angle grown by 30 percent for landmark tolerance; the model's
 * region label may differ slightly from the drawn polygons at their borders. A box off the face (hair,
 * background) is dropped. Pure, unit tested.
 */
export function findingMarkers(input: OverlayInput, f: Finding): Marker[] {
  const { width, height } = input;
  const poly = regionPolygon(input.landmarks, f.region, width, height);
  if (!poly) return [];
  const minR = Math.max(6, width * 0.018);
  const skin = REGIONS_BY_ANGLE[input.angle]
    .map((r) => regionPolygon(input.landmarks, r, width, height))
    .filter((p): p is Pt[] => p !== null)
    .map((p) => grow(p, 1.3));
  const boxes = f.boxes?.[input.angle] ?? [];
  const real = boxes
    .map((b) => boxToDisplay(b, width, height, input.mirrored ?? true))
    .filter((m) => skin.some((area) => inside({ x: m.cx, y: m.cy }, area)))
    .map((m) => ({ ...m, rx: Math.max(minR, m.rx), ry: Math.max(minR, m.ry) }));
  if (real.length || !input.simulated) return real;
  // Simulation: deterministic points inside the region (seeded by finding number and angle).
  let seed = (f.n * 7919 + input.angle.length * 104729) >>> 0;
  const next = () => {
    seed = (Math.imul(seed ^ (seed >>> 15), 2246822507) + 0x9e3779b9) >>> 0;
    return seed / 4294967296;
  };
  const xs = poly.map((p) => p.x);
  const ys = poly.map((p) => p.y);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const kind = TYPE_MARK[f.type].kind;
  const core = grow(poly, 0.8);
  const out: Marker[] = [];
  const want = simulatedMarkerCount(f.severity);
  for (let i = 0; i < 80 && out.length < want; i++) {
    const p = { x: x0 + next() * (x1 - x0), y: y0 + next() * (y1 - y0) };
    if (!inside(p, core)) continue;
    if (out.some((m) => Math.hypot(m.cx - p.x, m.cy - p.y) < minR * 3)) continue;
    const r = kind === 'spot' ? minR * (0.9 + next() * 0.4) : minR * (1.6 + next() * 1.2);
    out.push({ cx: p.x, cy: p.y, rx: r, ry: kind === 'spot' ? r : r * (0.7 + next() * 0.3) });
  }
  return out;
}

export type Callout = { n: number; badge: Pt; anchor: Pt; side: 'left' | 'right' };

export function badgeRadius(width: number): number {
  return Math.max(15, Math.round(width * 0.034));
}

/** Places callout badges in the side margins, sorted by height, without overlaps. Pure, unit tested. */
export function layoutCallouts(input: OverlayInput): Callout[] {
  const { width, height } = input;
  const r = badgeRadius(width);
  const mine = input.findings.filter((f) => f.angles.includes(input.angle));
  const faceXs = input.landmarks.map((p) => p.x * width);
  const faceMid = faceXs.length ? (Math.min(...faceXs) + Math.max(...faceXs)) / 2 : width / 2;
  const items = mine
    .map((f) => {
      const poly = regionPolygon(input.landmarks, f.region, width, height);
      if (!poly) return null;
      // The leader line points at the evidence when there is any, otherwise at the region.
      const marks = findingMarkers(input, f);
      const anchor = marks.length
        ? {
            x: marks.reduce((t, m) => t + m.cx, 0) / marks.length,
            y: marks.reduce((t, m) => t + m.cy, 0) / marks.length,
          }
        : centroid(poly);
      const side: 'left' | 'right' = anchor.x < faceMid ? 'left' : 'right';
      return { n: f.n, anchor, side };
    })
    .filter((x): x is { n: number; anchor: Pt; side: 'left' | 'right' } => x !== null);
  const out: Callout[] = [];
  for (const side of ['left', 'right'] as const) {
    const list = items.filter((i) => i.side === side).sort((a, b) => a.anchor.y - b.anchor.y);
    let lastY = -Infinity;
    for (const it of list) {
      const y = Math.min(height - r - 6, Math.max(it.anchor.y, lastY + 2.6 * r, r + 6));
      lastY = y;
      out.push({
        n: it.n,
        anchor: it.anchor,
        side,
        badge: { x: side === 'left' ? r + 10 : width - r - 10, y },
      });
    }
  }
  return out;
}

function path(ctx: CanvasRenderingContext2D, poly: readonly Pt[]) {
  ctx.beginPath();
  poly.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
  ctx.closePath();
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, rad: number) {
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

export function drawOverlay(ctx: CanvasRenderingContext2D, input: OverlayInput): void {
  const { width, height } = input;
  ctx.clearRect(0, 0, width, height);
  const lw = Math.max(2.5, width / 220);
  const mine = input.findings.filter((f) => f.angles.includes(input.angle));
  const strongest = new Map<string, Finding>();
  for (const f of mine) {
    const prev = strongest.get(f.region);
    if (!prev || f.severity > prev.severity) strongest.set(f.region, f);
  }
  const markers = new Map(mine.map((f) => [f.n, findingMarkers(input, f)]));
  // Region polygons: every assessed area is hatched in its own colour (D090). Areas with a finding get
  // a stronger hatch and a solid outline with a white halo; areas without one a lighter hatch and a
  // dashed outline. Severity is carried by the numbered badges, the finding type by the markers.
  for (const region of REGIONS_BY_ANGLE[input.angle]) {
    const poly = regionPolygon(input.landmarks, region, width, height);
    if (!poly) continue;
    const color = REGION_COLOR[region];
    const f = strongest.get(region);
    hatch(ctx, poly, color, lw, Boolean(f));
    path(ctx, poly);
    ctx.lineJoin = 'round';
    if (f) {
      ctx.setLineDash([]);
      ctx.lineWidth = lw * 2.4;
      ctx.strokeStyle = 'rgba(255,255,255,0.85)';
      ctx.stroke();
      ctx.lineWidth = lw * 1.4;
      ctx.strokeStyle = color;
      ctx.stroke();
    } else {
      ctx.lineWidth = lw * 1.8;
      ctx.strokeStyle = 'rgba(255,255,255,0.6)';
      ctx.setLineDash([lw * 3, lw * 2.5]);
      ctx.stroke();
      ctx.lineWidth = lw * 0.9;
      ctx.strokeStyle = color;
      ctx.stroke();
    }
  }
  ctx.setLineDash([]);

  // Evidence markers: where each finding is visible.
  for (const f of mine) {
    const mark = TYPE_MARK[f.type];
    for (const m of markers.get(f.n) ?? []) drawMarker(ctx, m, mark, lw);
  }

  const r = badgeRadius(width);
  // Labels must stay legible when the photo is shown at about half the page width (D092).
  const fontSize = Math.max(13, Math.round(r * 0.86));
  const byNumber = new Map(mine.map((f) => [f.n, f]));
  for (const c of layoutCallouts(input)) {
    const f = byNumber.get(c.n);
    const st = SEVERITY_STYLE[f?.severity ?? 1] ?? SEVERITY_STYLE[1]!;
    ctx.font = `700 ${fontSize}px "Helvetica Neue", Helvetica, Arial, sans-serif`;
    // A label never crosses the middle of the photo, so left and right labels can never overlap.
    const maxTextW = width / 2 - (r + 10) - r * 0.6 - fontSize * 1.4 - 6;
    let label = f && input.labelFor ? input.labelFor(f) : '';
    while (label && ctx.measureText(label).width > maxTextW)
      label = label.length > 4 ? `${label.slice(0, -2).trimEnd()}…` : '';
    const textW = label ? ctx.measureText(label).width : 0;
    const boxH = Math.round(fontSize * 1.9);
    const boxW = textW ? textW + fontSize * 1.4 : 0;
    const boxX = c.side === 'left' ? c.badge.x + r * 0.6 : c.badge.x - r * 0.6 - boxW;
    const boxY = c.badge.y - boxH / 2;
    const lineStartX = label
      ? c.side === 'left'
        ? boxX + boxW
        : boxX
      : c.side === 'left'
        ? c.badge.x + r
        : c.badge.x - r;

    // Leader lines with a white halo: one to every located spot of this finding (D102), so each spot
    // is pinned, or one to the region when the finding has no location. Each line ends in a pin dot.
    const own = markers.get(c.n) ?? [];
    const targets = own.length ? own.map((m) => ({ x: m.cx, y: m.cy })) : [c.anchor];
    for (const t of targets) {
      ctx.beginPath();
      ctx.moveTo(lineStartX, c.badge.y);
      ctx.lineTo(t.x, t.y);
      ctx.lineCap = 'round';
      ctx.strokeStyle = 'rgba(255,255,255,0.95)';
      ctx.lineWidth = lw * 2.4;
      ctx.stroke();
      ctx.strokeStyle = '#003A8C';
      ctx.lineWidth = lw * 1.1;
      ctx.stroke();
    }
    for (const t of targets) {
      ctx.beginPath();
      ctx.arc(t.x, t.y, lw * 2.6, 0, Math.PI * 2);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(t.x, t.y, lw * 1.6, 0, Math.PI * 2);
      ctx.fillStyle = '#003A8C';
      ctx.fill();
    }

    // Label box behind the badge.
    if (label) {
      ctx.save();
      ctx.shadowColor = 'rgba(4,34,76,0.35)';
      ctx.shadowBlur = lw * 4;
      roundRect(ctx, boxX, boxY, boxW, boxH, boxH / 2);
      ctx.fillStyle = 'rgba(255,255,255,0.96)';
      ctx.fill();
      ctx.restore();
      roundRect(ctx, boxX, boxY, boxW, boxH, boxH / 2);
      ctx.lineWidth = lw;
      ctx.strokeStyle = st.stroke;
      ctx.stroke();
      ctx.fillStyle = '#0B2242';
      ctx.textBaseline = 'middle';
      ctx.textAlign = c.side === 'left' ? 'left' : 'right';
      ctx.fillText(
        label,
        c.side === 'left' ? boxX + r * 0.75 + fontSize * 0.35 : boxX + boxW - r * 0.75 - fontSize * 0.35,
        c.badge.y + 1,
      );
    }

    // Numbered badge.
    ctx.save();
    ctx.shadowColor = 'rgba(4,34,76,0.4)';
    ctx.shadowBlur = lw * 5;
    ctx.beginPath();
    ctx.arc(c.badge.x, c.badge.y, r, 0, Math.PI * 2);
    ctx.fillStyle = st.badge;
    ctx.fill();
    ctx.restore();
    ctx.beginPath();
    ctx.arc(c.badge.x, c.badge.y, r, 0, Math.PI * 2);
    ctx.lineWidth = lw * 1.3;
    ctx.strokeStyle = '#FFFFFF';
    ctx.stroke();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `800 ${Math.round(r * 1.05)}px "Helvetica Neue", Helvetica, Arial, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(c.n), c.badge.x, c.badge.y + 1);
  }
}

function drawMarker(
  ctx: CanvasRenderingContext2D,
  m: Marker,
  mark: { color: string; kind: 'spot' | 'patch' },
  lw: number,
): void {
  ctx.save();
  if (mark.kind === 'patch') {
    // Soft area with a dashed outline: redness, dryness, flaking, shine, dullness.
    ctx.beginPath();
    ctx.ellipse(m.cx, m.cy, m.rx, m.ry, 0, 0, Math.PI * 2);
    const g = ctx.createRadialGradient(m.cx, m.cy, 0, m.cx, m.cy, Math.max(m.rx, m.ry));
    g.addColorStop(0, `${mark.color}55`);
    g.addColorStop(1, `${mark.color}14`);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.lineWidth = lw * 2.2;
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.stroke();
    ctx.setLineDash([lw * 2.2, lw * 1.6]);
    ctx.lineWidth = lw * 1.2;
    ctx.strokeStyle = mark.color;
    ctx.stroke();
  } else {
    // Ring with four aim ticks around a spot (blemish, dark spot), leaving the spot itself visible.
    const r = Math.max(m.rx, m.ry) * 1.25;
    ctx.beginPath();
    ctx.arc(m.cx, m.cy, r, 0, Math.PI * 2);
    ctx.lineWidth = lw * 2.4;
    ctx.strokeStyle = 'rgba(255,255,255,0.95)';
    ctx.stroke();
    ctx.lineWidth = lw * 1.3;
    ctx.strokeStyle = mark.color;
    ctx.stroke();
    ctx.lineCap = 'round';
    const ticks: [number, number][] = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];
    for (const [dx, dy] of ticks) {
      ctx.beginPath();
      ctx.moveTo(m.cx + dx * r * 1.15, m.cy + dy * r * 1.15);
      ctx.lineTo(m.cx + dx * r * 1.6, m.cy + dy * r * 1.6);
      ctx.lineWidth = lw * 2.2;
      ctx.strokeStyle = 'rgba(255,255,255,0.95)';
      ctx.stroke();
      ctx.lineWidth = lw * 1.1;
      ctx.strokeStyle = mark.color;
      ctx.stroke();
    }
  }
  ctx.restore();
}
