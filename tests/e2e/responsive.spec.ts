import { test, expect, type Page } from '@playwright/test';
import { syntheticLandmarks } from '../support/canonical';

/*
 * Responsive audit (owner feedback 2026-11-30, D105): the whole flow on phone, tablet, laptop, and desktop
 * sizes. On every screen: no horizontal scroll, no control whose text runs out of it, nothing cut off at
 * the screen edge, and the welcome art centred. A screenshot of each screen goes to test-results/responsive.
 */
const VIEWPORTS = [
  { name: 'phone-360', width: 360, height: 740, mobile: true },
  { name: 'galaxy-a55', width: 384, height: 832, mobile: true },
  { name: 'iphone-390', width: 390, height: 844, mobile: true },
  { name: 'phone-landscape', width: 832, height: 384, mobile: true },
  { name: 'tablet-portrait', width: 800, height: 1280, mobile: true },
  { name: 'laptop-1366', width: 1366, height: 768, mobile: false },
  { name: 'desktop-1920', width: 1920, height: 1080, mobile: false },
] as const;

const LANDMARKS = {
  front: syntheticLandmarks(0, 360, 480, 0.62),
  left: syntheticLandmarks(35, 360, 480, 0.62),
  right: syntheticLandmarks(-35, 360, 480, 0.62),
};

type Problem = { what: string; text: string };

/** Layout problems on the current screen (visible elements only). */
async function problems(page: Page): Promise<Problem[]> {
  return page.evaluate(() => {
    const out: { what: string; text: string }[] = [];
    const vw = document.documentElement.clientWidth;
    const label = (e: Element) => (e.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 60);
    const visible = (e: Element) => {
      const r = e.getBoundingClientRect();
      const st = getComputedStyle(e);
      return r.width > 0 && r.height > 0 && st.visibility !== 'hidden' && st.display !== 'none';
    };
    if (document.documentElement.scrollWidth > vw + 1) out.push({ what: 'horizontal scroll', text: '' });
    // Text that runs out of its control.
    for (const e of document.querySelectorAll(
      'button, .btn, a.link, .answer, .chip, label.check, .eyebrow',
    )) {
      if (!visible(e)) continue;
      // The text itself must lie inside the control (scrollWidth would also count the clipped shine).
      const box = e.getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(e);
      const t = range.getBoundingClientRect();
      if (t.width > 0 && (t.left < box.left - 1 || t.right > box.right + 1))
        out.push({ what: 'text overflows its control', text: label(e) });
    }
    // Anything cut off at the side of the screen (fixed decorations excluded).
    for (const e of document.querySelectorAll('main *, footer *, header *')) {
      if (!visible(e) || e.closest('[aria-hidden="true"], .bg-blobs, .bg-bubbles, .topbar-sweep')) continue;
      const r = e.getBoundingClientRect();
      if (r.right > vw + 1 || r.left < -1) {
        const clip = e.closest('.hero, .capture-stage, .cam, .photo-frame, .result-doc, .topbar');
        if (clip && getComputedStyle(clip).overflow === 'hidden') continue;
        out.push({ what: 'cut off at the screen edge', text: `${e.tagName.toLowerCase()} ${label(e)}` });
      }
    }
    return out.slice(0, 12);
  });
}

async function audit(page: Page, vp: string, screen: string) {
  await page.waitForTimeout(700);
  await page.screenshot({
    path: `test-results/responsive/${vp}-${screen}.jpg`,
    type: 'jpeg',
    quality: 70,
    fullPage: true,
    animations: 'disabled',
  });
  expect(await problems(page), `${vp} ${screen}`).toEqual([]);
}

for (const vp of VIEWPORTS) {
  test.describe(vp.name, () => {
    test.use({
      viewport: { width: vp.width, height: vp.height },
      hasTouch: vp.mobile,
      isMobile: vp.mobile,
      deviceScaleFactor: vp.mobile ? 2 : 1,
    });

    test(`responsive flow on ${vp.name}`, async ({ page }) => {
      test.setTimeout(150_000);
      await page.addInitScript((lm) => {
        (window as unknown as { __SB_TEST_LANDMARKS__: (a: string) => unknown }).__SB_TEST_LANDMARKS__ = (
          angle: string,
        ) => [lm[angle as 'front']];
      }, LANDMARKS);
      await page.goto('/');
      await expect(page.getByTestId('start')).toBeVisible();
      // A tap on the welcome art must not leave it off centre (touch parallax, D105).
      if (vp.mobile) await page.locator('.hero-products').tap({ position: { x: 10, y: 10 } });
      await page.waitForTimeout(500);
      const off = await page.evaluate(() => {
        const box = document.querySelector('.hero-products')!.getBoundingClientRect();
        const imgs = [...document.querySelectorAll('.hero-products .hp')].map((i) =>
          i.getBoundingClientRect(),
        );
        const left = Math.min(...imgs.map((r) => r.left));
        const right = Math.max(...imgs.map((r) => r.right));
        return Math.abs((left + right) / 2 - (box.left + box.right) / 2);
      });
      expect(off, 'welcome products centred').toBeLessThan(12);
      await audit(page, vp.name, '01-welcome');

      await page.getByTestId('start').click();
      await expect(page.getByTestId('consent-a')).toBeVisible();
      await audit(page, vp.name, '02-consent');
      await page.getByTestId('consent-a').check();
      await page.getByTestId('consent-b').check();
      await page.getByTestId('consent-agree').click();
      await expect(page.getByTestId('age-25-34')).toBeVisible();
      await audit(page, vp.name, '03-age');
      await page.getByTestId('age-25-34').click();
      for (let i = 0; i < 6; i++) {
        await expect(page.getByText(`Pertanyaan ${i + 1} dari 6`)).toBeVisible();
        if (i === 0) await audit(page, vp.name, '04-question');
        await page.getByTestId(`opt-${i === 5 ? 1 : 2}`).click();
      }
      for (let i = 0; i < 3; i++) {
        await expect(page.getByTestId('shutter')).toBeEnabled({ timeout: 30_000 });
        if (i === 0) {
          await audit(page, vp.name, '05-capture');
          // The shutter is in view without scrolling (it was hidden on a phone on its side).
          const b = (await page.getByTestId('shutter').boundingBox())!;
          expect(b.y + b.height, 'shutter in view').toBeLessThanOrEqual(vp.height);
        }
        await page.getByTestId('shutter').click();
        await expect(page.getByTestId('use-photo')).toBeEnabled();
        if (i === 2) await audit(page, vp.name, '06-capture-frozen');
        await page.getByTestId('use-photo').click();
      }
      await expect(page.getByTestId('result')).toBeVisible({ timeout: 30_000 });
      await page.evaluate(() => document.querySelectorAll('.reveal').forEach((e) => e.classList.add('in')));
      await audit(page, vp.name, '07-result');

      await page.getByTestId('record-outcome').click();
      await expect(page.getByTestId('outcome-form')).toBeVisible();
      await audit(page, vp.name, '08-outcome');
      // The longest state of the page: every customer field filled, the consents, and the sent notice.
      await page.getByTestId('customer-name').fill('Sari Contoh Dengan Nama Yang Cukup Panjang');
      await page.getByTestId('customer-phone').fill('081234567890');
      await page.getByTestId('customer-email').fill('pelanggan.dengan.alamat.panjang@contoh.co.id');
      await page.getByTestId('customer-consent').check();
      await page.getByTestId('email-send').click();
      await expect(page.getByTestId('email-sent')).toBeVisible({ timeout: 90_000 });
      await audit(page, vp.name, '09-outcome-sent');
    });
  });
}
