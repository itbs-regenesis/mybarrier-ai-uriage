import type { Angle } from '@/domain/taxonomy';
import type { Finding } from '@/domain/findings';
import { centroid, REGIONS_BY_ANGLE, regionPolygon, type Pt } from '@/domain/regions';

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
};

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
      const anchor = centroid(poly);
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
  // Region polygons: findings filled and outlined with a white halo; examined regions dashed.
  for (const region of REGIONS_BY_ANGLE[input.angle]) {
    const poly = regionPolygon(input.landmarks, region, width, height);
    if (!poly) continue;
    const f = strongest.get(region);
    path(ctx, poly);
    if (f) {
      const st = SEVERITY_STYLE[f.severity] ?? SEVERITY_STYLE[1]!;
      ctx.fillStyle = st.fill;
      ctx.fill();
      ctx.setLineDash([]);
      ctx.lineJoin = 'round';
      ctx.lineWidth = lw * 2.4;
      ctx.strokeStyle = 'rgba(255,255,255,0.85)';
      ctx.stroke();
      ctx.lineWidth = lw * 1.3;
      ctx.strokeStyle = st.stroke;
      ctx.stroke();
    } else {
      ctx.lineWidth = lw * 0.9;
      ctx.strokeStyle = 'rgba(255,255,255,0.8)';
      ctx.setLineDash([lw * 3, lw * 2.5]);
      ctx.stroke();
    }
  }
  ctx.setLineDash([]);

  const r = badgeRadius(width);
  const fontSize = Math.max(12, Math.round(r * 0.78));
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

    // Leader line with a white halo, ending in a dot on the region.
    ctx.beginPath();
    ctx.moveTo(lineStartX, c.badge.y);
    ctx.lineTo(c.anchor.x, c.anchor.y);
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(255,255,255,0.95)';
    ctx.lineWidth = lw * 2.6;
    ctx.stroke();
    ctx.strokeStyle = '#003A8C';
    ctx.lineWidth = lw * 1.2;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(c.anchor.x, c.anchor.y, lw * 2.6, 0, Math.PI * 2);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(c.anchor.x, c.anchor.y, lw * 1.6, 0, Math.PI * 2);
    ctx.fillStyle = '#003A8C';
    ctx.fill();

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
