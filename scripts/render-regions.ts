import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { REGIONS_BY_ANGLE, regionPolygon } from '../src/domain/regions';
import type { Angle } from '../src/domain/observation';
import { syntheticLandmarks } from '../tests/support/canonical';

/**
 * Renders the canonical face mesh (points only, no real face) with the region polygons at 0, +35 and
 * -35 degrees of yaw into docs/images/regions-*.png, for visual verification of src/domain/regions.ts.
 *   npx tsx scripts/render-regions.ts
 */
const W = 600;
const H = 800;
const COLORS: Record<string, string> = {
  forehead: '#3DBBEE',
  left_cheek: '#B34747',
  right_cheek: '#B7791F',
  nose: '#167A66',
  chin: '#0054B8',
  perioral: '#8E44AD',
  under_eye_left: '#E67E22',
  under_eye_right: '#16A085',
};

function svg(angle: Angle, yaw: number): string {
  const lm = syntheticLandmarks(yaw, W, H, 0.7);
  const dots = lm
    .slice(0, 468)
    .map((p) => `<circle cx="${(p.x * W).toFixed(1)}" cy="${(p.y * H).toFixed(1)}" r="1.6" fill="#9AA8B8"/>`)
    .join('');
  const polys = REGIONS_BY_ANGLE[angle]
    .map((r) => {
      const poly = regionPolygon(lm, r, W, H)!;
      const pts = poly.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
      const cx = poly.reduce((s, p) => s + p.x, 0) / poly.length;
      const cy = poly.reduce((s, p) => s + p.y, 0) / poly.length;
      return `<polygon points="${pts}" fill="${COLORS[r]}" fill-opacity="0.35" stroke="${COLORS[r]}" stroke-width="2"/><text x="${cx.toFixed(0)}" y="${cy.toFixed(0)}" font-size="13" font-family="Arial" text-anchor="middle" fill="#0B2242">${r}</text>`;
    })
    .join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><rect width="100%" height="100%" fill="#fff"/>${dots}${polys}<text x="12" y="24" font-family="Arial" font-size="16" fill="#003A8C">${angle} (yaw ${yaw}) canonical mesh, unmirrored</text></svg>`;
}

async function main() {
  mkdirSync('docs/images', { recursive: true });
  const browser = await chromium.launch({ channel: 'chromium' });
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  for (const [angle, yaw] of [
    ['front', 0],
    ['left', 35],
    ['right', -35],
  ] as const) {
    await page.setContent(`<html><body style="margin:0">${svg(angle, yaw)}</body></html>`);
    const file = `docs/images/regions-${angle}.png`;
    writeFileSync(file, await page.screenshot({ type: 'png' }));
    console.log(file);
  }
  await browser.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
