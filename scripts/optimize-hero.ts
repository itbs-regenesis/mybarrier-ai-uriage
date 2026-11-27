import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

/**
 * One-off asset optimisation (DECISIONS.md D049): converts the prototype's 3.4 MB hero background PNG
 * (public/assets/hero-background.png, not committed) to a 1600 px wide WebP using the browser's encoder.
 *   npx tsx scripts/optimize-hero.ts
 */
async function main() {
  const png = readFileSync('public/assets/hero-background.png').toString('base64');
  const browser = await chromium.launch({ channel: 'chromium' });
  const page = await browser.newPage();
  const dataUrl = await page.evaluate(async (b64) => {
    const img = new Image();
    img.src = `data:image/png;base64,${b64}`;
    await img.decode();
    const w = 1600;
    const h = Math.round((img.height / img.width) * w);
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    c.getContext('2d')!.drawImage(img, 0, 0, w, h);
    return c.toDataURL('image/webp', 0.7);
  }, png);
  await browser.close();
  const out = Buffer.from(dataUrl.split(',')[1]!, 'base64');
  writeFileSync('public/assets/hero-background.webp', out);
  console.log(`hero-background.webp ${out.length} bytes`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
