import type { Angle } from '@/domain/observation';
import type { Finding } from '@/domain/findings';
import { centroid, REGIONS_BY_ANGLE, regionPolygon, type Pt } from '@/domain/regions';

/**
 * Deterministic overlay renderer (prompt 8.5). Draws region polygons, thin leader lines, and numbered
 * callouts on a transparent canvas laid over the UNMODIFIED photo. Geometry comes only from MediaPipe
 * landmarks; nothing is invented. The photo pixels are never changed.
 */

export const SEVERITY_STYLE: Record<number, { fill: string; stroke: string }> = {
  1: { fill: 'rgba(183,121,31,0.26)', stroke: '#B7791F' },
  2: { fill: 'rgba(183,121,31,0.42)', stroke: '#8A5A12' },
  3: { fill: 'rgba(179,71,71,0.45)', stroke: '#B34747' },
};

export type OverlayInput = {
  width: number;
  height: number;
  angle: Angle;
  landmarks: readonly Pt[];
  findings: readonly Finding[];
};

export type Callout = { n: number; badge: Pt; anchor: Pt; side: 'left' | 'right' };

/** Places callout badges in the side margins, sorted by height, without overlaps. Pure, unit tested. */
export function layoutCallouts(input: OverlayInput): Callout[] {
  const { width, height } = input;
  const r = Math.max(13, Math.round(width * 0.024));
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
      const y = Math.min(height - r - 4, Math.max(it.anchor.y, lastY + 2.4 * r, r + 4));
      lastY = y;
      out.push({
        n: it.n,
        anchor: it.anchor,
        side,
        badge: { x: side === 'left' ? r + 8 : width - r - 8, y },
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

export function drawOverlay(ctx: CanvasRenderingContext2D, input: OverlayInput): void {
  const { width, height } = input;
  ctx.clearRect(0, 0, width, height);
  const lw = Math.max(1.5, width / 420);
  const mine = input.findings.filter((f) => f.angles.includes(input.angle));
  // Examined regions without a finding: a faint outline only.
  for (const region of REGIONS_BY_ANGLE[input.angle]) {
    const poly = regionPolygon(input.landmarks, region, width, height);
    if (!poly) continue;
    const f = mine.filter((x) => x.region === region).sort((a, b) => b.severity - a.severity)[0];
    path(ctx, poly);
    if (f) {
      const st = SEVERITY_STYLE[f.severity] ?? SEVERITY_STYLE[1]!;
      ctx.fillStyle = st.fill;
      ctx.fill();
      ctx.lineWidth = lw;
      ctx.strokeStyle = st.stroke;
      ctx.setLineDash([]);
    } else {
      ctx.lineWidth = lw * 0.8;
      ctx.strokeStyle = 'rgba(255,255,255,0.75)';
      ctx.setLineDash([lw * 3, lw * 3]);
    }
    ctx.stroke();
  }
  ctx.setLineDash([]);
  const r = Math.max(13, Math.round(width * 0.024));
  for (const c of layoutCallouts(input)) {
    ctx.beginPath();
    ctx.moveTo(c.badge.x + (c.side === 'left' ? r : -r), c.badge.y);
    ctx.lineTo(c.anchor.x, c.anchor.y);
    ctx.strokeStyle = 'rgba(255,255,255,0.95)';
    ctx.lineWidth = lw * 2.2;
    ctx.stroke();
    ctx.strokeStyle = '#003A8C';
    ctx.lineWidth = lw;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(c.anchor.x, c.anchor.y, lw * 2.2, 0, Math.PI * 2);
    ctx.fillStyle = '#003A8C';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(c.badge.x, c.badge.y, r, 0, Math.PI * 2);
    ctx.fillStyle = '#003A8C';
    ctx.fill();
    ctx.lineWidth = lw * 1.4;
    ctx.strokeStyle = '#FFFFFF';
    ctx.stroke();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `700 ${Math.round(r * 1.1)}px "Helvetica Neue", Helvetica, Arial, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(c.n), c.badge.x, c.badge.y + 1);
  }
}
