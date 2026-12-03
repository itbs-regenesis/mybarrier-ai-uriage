import { test, expect, type Page } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { syntheticLandmarks } from '../support/canonical';

/*
 * The emailed PDF must contain the annotated photos and the product images (manager report 2026-11-30:
 * on a phone they were missing). The PDF is taken from the email request, and every section image in it
 * is decoded in the browser: a section that should show pictures must not be plain white and text only.
 * WebKit (every browser on an iPhone) has no fake camera here, so it skips the photo step and checks the
 * product images; Chromium runs the full flow with photos.
 */
const LANDMARKS = {
  front: syntheticLandmarks(0, 360, 480, 0.62),
  left: syntheticLandmarks(35, 360, 480, 0.62),
  right: syntheticLandmarks(-35, 360, 480, 0.62),
};

async function toResult(page: Page, withPhotos: boolean) {
  await page.addInitScript((lm) => {
    (window as unknown as { __SB_TEST_LANDMARKS__: (a: string) => unknown }).__SB_TEST_LANDMARKS__ = (
      angle: string,
    ) => [lm[angle as 'front']];
  }, LANDMARKS);
  await page.goto('/');
  await page.getByTestId('start').click();
  await page.getByTestId('consent-a').check();
  await page.getByTestId('consent-b').check();
  await page.getByTestId('consent-agree').click();
  await page.getByTestId('age-25-34').click();
  for (let i = 0; i < 6; i++) {
    await expect(page.getByText(`Pertanyaan ${i + 1} dari 6`)).toBeVisible();
    await page.getByTestId(`opt-${i === 5 ? 1 : 2}`).click();
  }
  if (withPhotos) {
    for (let i = 0; i < 3; i++) {
      await expect(page.getByTestId('shutter')).toBeEnabled({ timeout: 30_000 });
      await page.getByTestId('shutter').click();
      await expect(page.getByTestId('use-photo')).toBeEnabled();
      await page.getByTestId('use-photo').click();
    }
  } else {
    await page.getByTestId('photo-fallback').click({ timeout: 30_000 });
  }
  await expect(page.getByTestId('result')).toBeVisible({ timeout: 30_000 });
}

/** The PDF bytes of the multipart email request. */
function pdfFrom(body: Buffer): Buffer {
  const start = body.indexOf('%PDF-');
  const end = body.lastIndexOf('%%EOF');
  return body.subarray(start, end + 5);
}

/** Every JPEG stream (one per result section) in the PDF. */
function jpegs(pdf: Buffer): Buffer[] {
  const out: Buffer[] = [];
  let i = 0;
  while ((i = pdf.indexOf(Buffer.from([0xff, 0xd8, 0xff]), i)) !== -1) {
    const end = pdf.indexOf(Buffer.from([0xff, 0xd9]), i);
    const next = pdf.indexOf(Buffer.from('endstream'), i);
    const stop = next !== -1 ? next : end + 2;
    out.push(pdf.subarray(i, stop));
    i = stop;
  }
  return out;
}

/** Share of strongly coloured pixels (packshots and photos are colourful; white cards with text are not). */
async function colourShare(page: Page, jpeg: Buffer): Promise<number> {
  return page.evaluate(async (b64) => {
    const img = await createImageBitmap(await (await fetch(`data:image/jpeg;base64,${b64}`)).blob());
    const c = document.createElement('canvas');
    c.width = img.width;
    c.height = img.height;
    const ctx = c.getContext('2d')!;
    ctx.drawImage(img, 0, 0);
    const d = ctx.getImageData(0, 0, c.width, c.height).data;
    let n = 0;
    let colourful = 0;
    for (let i = 0; i < d.length; i += 16) {
      const max = Math.max(d[i]!, d[i + 1]!, d[i + 2]!);
      const min = Math.min(d[i]!, d[i + 1]!, d[i + 2]!);
      n++;
      if (max - min > 60 && max > 90) colourful++;
    }
    return colourful / n;
  }, jpeg.toString('base64'));
}

test('the emailed PDF keeps the photos and the product images', async ({ page, browserName }, info) => {
  const withPhotos = browserName === 'chromium';
  await toResult(page, withPhotos);
  // Keep a copy of the PDF the page uploads (WebKit does not expose multipart bodies to page.route).
  await page.evaluate(() => {
    const w = window as unknown as { __pdf?: string };
    const orig = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      const pdf = init?.body instanceof FormData ? init.body.get('pdf') : null;
      if (pdf instanceof Blob) {
        const bytes = new Uint8Array(await pdf.arrayBuffer());
        let bin = '';
        for (let i = 0; i < bytes.length; i += 0x8000)
          bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
        w.__pdf = btoa(bin);
      }
      return orig(input, init);
    };
  });
  await page.getByTestId('record-outcome').click();
  await page.getByTestId('customer-email').fill('pelanggan@contoh.co.id');
  await page.getByTestId('customer-consent').check();
  await page.getByTestId('email-send').click();
  await expect(page.getByTestId('email-sent')).toBeVisible({ timeout: 90_000 });
  const b64 = await page.evaluate(() => (window as unknown as { __pdf?: string }).__pdf ?? '');
  expect(b64.length).toBeGreaterThan(1000);
  const pdf = pdfFrom(Buffer.from(b64, 'base64'));
  const dir = `test-results/pdf-${info.project.name}`;
  mkdirSync(dir, { recursive: true });
  writeFileSync(`${dir}/report.pdf`, pdf);
  const parts = jpegs(pdf);
  const shares: number[] = [];
  for (const [i, j] of parts.entries()) {
    writeFileSync(`${dir}/section-${String(i + 1).padStart(2, '0')}.jpg`, j);
    shares.push(await colourShare(page, j));
  }
  // Compare each PDF section with the same section on screen: a section whose packshots or photos were
  // lost in the PDF has far fewer coloured pixels than its live rendering.
  await page.getByRole('button', { name: /Kembali ke hasil/ }).click();
  await expect(page.getByTestId('result')).toBeVisible();
  await page.evaluate(() => document.querySelectorAll('.reveal').forEach((e) => e.classList.add('in')));
  const sections = page.locator('[data-pdf-section]');
  expect(parts.length).toBe(await sections.count());
  for (let i = 0; i < parts.length; i++) {
    const section = sections.nth(i);
    if ((await section.locator('img, canvas').count()) === 0) continue;
    const live = await colourShare(page, await section.screenshot({ type: 'jpeg', animations: 'disabled' }));
    expect(shares[i]!, `section ${i + 1} lost its pictures (live ${live.toFixed(3)})`).toBeGreaterThan(
      live * 0.5,
    );
  }
});
