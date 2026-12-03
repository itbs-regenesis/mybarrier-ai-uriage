import { test, expect, type Page, type TestInfo } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import postgres from 'postgres';
import { syntheticLandmarks } from '../support/canonical';
import { ADMIN_PASSWORD, urls } from '../support/testServer';
import { E2E_DB } from '../../playwright.config';

/*
 * Event edition e2e (no login). The camera is Chromium's fake device fed with a synthetic skin-toned
 * video; captures are 3:4 crops (540x720 from the 640x480 feed), so the stubbed landmarks are made for
 * that crop. No real face is used anywhere.
 */
const CROP_W = 360;
const CROP_H = 480;
const LANDMARKS = {
  front: syntheticLandmarks(0, CROP_W, CROP_H, 0.62),
  left: syntheticLandmarks(35, CROP_W, CROP_H, 0.62),
  right: syntheticLandmarks(-35, CROP_W, CROP_H, 0.62),
};

let sql: postgres.Sql;
test.beforeAll(() => {
  sql = postgres(urls(E2E_DB).migrator, { max: 1, onnotice: () => {} });
});
test.afterAll(async () => {
  await sql.end();
});
const count = async (table: string) =>
  Number((await sql.unsafe(`select count(*)::int as n from ${table}`))[0]!.n);

async function shot(page: Page, info: TestInfo, name: string, fullPage = true) {
  // Let the screen transition and the entrance animations settle.
  await page.waitForTimeout(900);
  await page.screenshot({
    path: `docs/screenshots/${info.project.name}-${name}.jpg`,
    type: 'jpeg',
    quality: 72,
    fullPage,
    animations: 'disabled',
  });
}

/** Stubs MediaPipe with synthetic landmarks (canonical model, no real face) and optionally a mock AI scenario. */
async function prepare(page: Page, mockScenario?: string) {
  await page.addInitScript(
    ({ lm, scenario }) => {
      (window as unknown as { __SB_TEST_LANDMARKS__: (a: string) => unknown }).__SB_TEST_LANDMARKS__ = (
        angle: string,
      ) => [lm[angle as 'front']];
      if (scenario) sessionStorage.setItem('sb.mockScenario', scenario);
    },
    { lm: LANDMARKS, scenario: mockScenario ?? null },
  );
  await page.goto('/');
  await expect(page.getByTestId('start')).toBeVisible();
}

async function noPageScroll(page: Page, label: string) {
  const over = await page.evaluate(() => ({
    v: document.documentElement.scrollHeight - window.innerHeight,
    h: document.documentElement.scrollWidth - window.innerWidth,
  }));
  expect(over.v, `${label}: vertical overflow`).toBeLessThanOrEqual(1);
  expect(over.h, `${label}: horizontal overflow`).toBeLessThanOrEqual(1);
}

async function consentAndAge(page: Page, age = '25-34') {
  await page.getByTestId('start').click();
  await expect(page.getByRole('heading', { name: 'Persetujuan Pemrosesan Data Pribadi' })).toBeVisible();
  await expect(page.getByTestId('consent-agree')).toBeDisabled();
  await page.getByTestId('consent-a').check();
  await expect(page.getByTestId('consent-agree')).toBeDisabled();
  await page.getByTestId('consent-b').check();
  await page.getByTestId('consent-agree').click();
  await page.getByTestId(`age-${age}`).click();
}

async function answerAll(page: Page, answers: number[]) {
  for (let i = 0; i < answers.length; i++) {
    await expect(page.getByText(`Pertanyaan ${i + 1} dari 6`)).toBeVisible();
    await page.getByTestId(`opt-${answers[i]}`).click();
  }
}

async function captureAngle(page: Page) {
  await expect(page.getByTestId('shutter')).toBeEnabled({ timeout: 30_000 });
  await page.getByTestId('shutter').click();
  // Freeze: the live video is hidden and paused, the frozen shot is shown at once.
  await expect(page.locator('.cam-frozen')).toHaveClass(/is-shown/);
  expect(await page.locator('.cam-video').evaluate((v: HTMLVideoElement) => v.paused)).toBe(true);
  await expect(page.getByTestId('use-photo')).toBeEnabled();
  await page.getByTestId('use-photo').click();
}

test('full flow: consent, questions, three frozen photos, analysis, email PDF, outcome', async ({
  page,
}, info) => {
  await prepare(page, 'severe');
  // The hero title is one line, fully visible, without a focus ring.
  const title = await page.locator('#welcome-title').evaluate((h) => {
    const cs = getComputedStyle(h);
    const copyBox = h.parentElement!.getBoundingClientRect();
    const r = h.getBoundingClientRect();
    return {
      lines: Math.round(r.height / parseFloat(cs.lineHeight)),
      fits: r.right <= copyBox.right + 1,
      ring: cs.boxShadow,
    };
  });
  expect(title).toEqual({ lines: 1, fits: true, ring: 'none' });
  await shot(page, info, '01-welcome', false);
  const before = await count('consultations');
  await page.getByTestId('start').click();
  await expect(page.getByTestId('consent-a')).toBeVisible();
  await noPageScroll(page, 'consent');
  await shot(page, info, '02-consent', false);
  await page.getByTestId('consent-a').check();
  await page.getByTestId('consent-b').check();
  await page.getByTestId('consent-agree').click();
  await page.getByTestId('age-25-34').click();
  await expect(page.getByText('Pertanyaan 1 dari 6')).toBeVisible();
  await shot(page, info, '03-question', false);
  await answerAll(page, [1, 1, 1, 1, 0, 0]);

  // Straight to the camera: no "optional photo" page, no upload, no skip.
  await expect(page.getByTestId('capture-hint')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText('Unggah foto')).toHaveCount(0);
  await expect(page.getByTestId('photo-fallback')).toHaveCount(0);
  await noPageScroll(page, 'capture');
  await shot(page, info, '04-capture', false);
  await captureAngle(page);
  await captureAngle(page);
  await expect(page.getByTestId('shutter')).toBeEnabled({ timeout: 30_000 });
  await page.getByTestId('shutter').click();
  await expect(page.getByTestId('use-photo')).toBeEnabled();
  await shot(page, info, '05-capture-frozen', false);
  await page.getByTestId('use-photo').click();

  await expect(page.getByTestId('result')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('profile-card')).toHaveAttribute('data-profile', 'stressed');
  await expect(page.locator('.face-card')).toHaveCount(3);
  await expect(page.getByTestId('key-findings').first().locator('li')).not.toHaveCount(0);
  await expect(page.getByTestId('area-table')).toBeVisible();
  await expect(page.getByTestId('summary')).toContainText('dari 15');
  await expect(page.getByTestId('disclaimer')).toContainText('bukan diagnosis medis');
  // Removed sections stay removed.
  for (const gone of ['Perbandingan', 'Linimasa', 'Catatan untuk Dermo Advisor', 'Kode penghapusan'])
    await expect(page.getByText(gone)).toHaveCount(0);
  // The result photo uses the same 3:4 framing as the preview.
  const ratio = await page
    .locator('.photo-frame img')
    .first()
    .evaluate((i: HTMLImageElement) => i.naturalWidth / i.naturalHeight);
  expect(ratio).toBeCloseTo(0.75, 2);
  await page.evaluate(() => document.querySelectorAll('.reveal').forEach((e) => e.classList.add('in')));
  await shot(page, info, '06-result');

  // The categories are broken down on the result.
  await expect(page.getByTestId('breakdown')).toBeVisible();
  // There is no email button on the result any more: it is on the outcome page (D115).
  await expect(page.getByTestId('send-email')).toHaveCount(0);

  // Outcome page: optional customer data, and the emailed PDF (mock provider).
  await page.getByTestId('record-outcome').click();
  await expect(page.getByTestId('outcome-form')).toBeVisible();
  await expect(page.getByTestId('email-send')).toBeDisabled();
  await expect(page.getByTestId('customer-consent')).toHaveCount(0);
  await page.getByTestId('customer-name').fill('Sari Contoh');
  await page.getByTestId('customer-phone').fill('0812 3456 7890');
  await page.getByTestId('customer-consent').check();
  await expect(page.getByTestId('email-send')).toBeDisabled();
  await page.getByTestId('customer-email').fill('pelanggan@contoh');
  await expect(page.getByTestId('email-send')).toBeDisabled();
  await page.getByTestId('customer-email').fill('pelanggan@contoh.co.id');
  await expect(page.getByTestId('email-send')).toBeEnabled();
  await page.getByTestId('email-send').click();
  await expect(page.getByTestId('email-sent')).toBeVisible({ timeout: 60_000 });
  await shot(page, info, '07-email');
  // The entries survive a look back at the result.
  await page.getByRole('button', { name: /Kembali ke hasil/ }).click();
  await expect(page.getByTestId('result')).toBeVisible();
  await page.getByTestId('record-outcome').click();
  await expect(page.getByTestId('customer-name')).toHaveValue('Sari Contoh');
  await expect(page.getByTestId('email-sent')).toBeVisible();

  // Then the Guardian store and DA dropdowns and the SKU stepper.
  await expect(page.getByTestId('store').locator('option')).toHaveCount(35);
  // Eight Dermo Advisors and the placeholder (D120).
  await expect(page.getByTestId('da').locator('option')).toHaveCount(9);
  await page.getByTestId('store').selectOption('GUARD KOTA KASABLANKA');
  await page.getByTestId('da').selectOption('SYAFIKA');
  await page.getByTestId('purchase-yes').click();
  await page.getByTestId('sku-2').click();
  await page.getByRole('button', { name: 'Tambah jumlah SKU' }).click();
  await expect(page.getByTestId('sku-value')).toHaveText('3');
  await page.getByTestId('basket').fill('455000');
  await page.getByTestId('reward-SAMPLE').click();
  await shot(page, info, '08-outcome');
  await page.getByTestId('outcome-save').click();
  await expect(page.getByText('Hasil konsultasi tersimpan. Terima kasih!')).toBeVisible();

  expect(await count('consultations')).toBe(before + 1);
  const row =
    await sql`select r.basis, r.final_profile, o.store_name, o.da_name, o.sku_count, o.basket_idr, c.email_sends
    from consultations c join results r on r.consultation_id = c.id join outcomes o on o.consultation_id = c.id order by c.started_at desc limit 1`;
  expect(row[0]).toMatchObject({
    basis: 'questionnaire_and_photo',
    final_profile: 'stressed',
    store_name: 'GUARD KOTA KASABLANKA',
    da_name: 'SYAFIKA',
    sku_count: 3,
    basket_idr: 455000,
    email_sends: 1,
  });

  const lead =
    await sql`select name, phone, email, email_sent_at from leads order by created_at desc limit 1`;
  expect(lead[0]).toMatchObject({
    name: 'Sari Contoh',
    phone: '081234567890',
    email: 'pelanggan@contoh.co.id',
  });
  expect(lead[0]!.email_sent_at).not.toBeNull();

  await page.getByTestId('back-to-start').click();
  await expect(page.getByTestId('start')).toBeVisible();
});

test('declining consent stores nothing', async ({ page }) => {
  await prepare(page);
  const before = [await count('consultations'), await count('consent_records')];
  await page.getByTestId('start').click();
  await page.getByTestId('consent-decline').click();
  await expect(page.getByRole('heading', { name: 'Terima kasih sudah mampir' })).toBeVisible();
  expect([await count('consultations'), await count('consent_records')]).toEqual(before);
});

test('under 18 ends politely and stores nothing', async ({ page }) => {
  await prepare(page);
  const before = [await count('consultations'), await count('consent_records')];
  await page.getByTestId('start').click();
  await page.getByTestId('consent-a').check();
  await page.getByTestId('consent-b').check();
  await page.getByTestId('consent-agree').click();
  await page.getByTestId('age-under18').click();
  await expect(page.getByText('18 tahun ke atas')).toBeVisible();
  await page.waitForTimeout(500);
  expect([await count('consultations'), await count('consent_records')]).toEqual(before);
});

test('AI failure falls back to the questionnaire result', async ({ page }) => {
  await prepare(page, 'error');
  await consentAndAge(page);
  await answerAll(page, [0, 0, 0, 0, 0, 2]);
  await captureAngle(page);
  await captureAngle(page);
  await captureAngle(page);
  await expect(page.getByTestId('basis-note')).toContainText('Analisis foto belum berhasil', {
    timeout: 30_000,
  });
  await expect(page.getByTestId('profile-card')).toHaveAttribute('data-profile', 'stable');
  await expect(page.getByTestId('products').locator('[data-sku="depiderm"]')).toBeVisible();
  // The provider failing (a rate limit takes the same path) costs two attempts per photo, nothing more.
  const failed = await sql`select count(*)::int as n from ai_usage
    where status = 'error' and consultation_id = (select id from consultations order by started_at desc limit 1)`;
  expect(failed[0]!.n).toBe(6);
  // The counter keeps working: the Dermo Advisor can still record the visit.
  await page.getByTestId('record-outcome').click();
  await page.getByTestId('store').selectOption('GUARD KOTA KASABLANKA');
  await page.getByTestId('da').selectOption('BOGI');
  await page.getByTestId('purchase-no').click();
  await page.getByTestId('outcome-save').click();
  await expect(page.getByText('Hasil konsultasi tersimpan. Terima kasih!')).toBeVisible();
});

test('online only: a lost connection stops on a retry screen, then continues', async ({ page, context }) => {
  await prepare(page);
  await page.getByTestId('start').click();
  await page.getByTestId('consent-a').check();
  await page.getByTestId('consent-b').check();
  await page.getByTestId('consent-agree').click();
  await context.setOffline(true);
  await page.getByTestId('age-45-54').click();
  await answerAll(page, [2, 1, 2, 1, 2, 3]);
  await expect(page.getByRole('heading', { name: 'Koneksi internet terputus' })).toBeVisible();
  await expect(page.getByText('Koneksi internet terputus. Analisis ini membutuhkan internet')).toBeVisible();
  // Nothing is queued on the device any more (D081).
  expect(await page.evaluate(async () => (await indexedDB.databases()).map((d) => d.name))).not.toContain(
    'skinbarrier',
  );
  await context.setOffline(false);
  await page.getByTestId('back-to-start').click();
  await expect(page.getByTestId('shutter')).toBeVisible({ timeout: 30_000 });
});
test('reduced motion keeps a gentle mode: illustration loops and hover light still run', async ({ page }) => {
  // Windows "Animation effects" off or Android "Remove animations" reports reduced motion (D082).
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await prepare(page);
  await consentAndAge(page);
  await expect(page.locator('.illus svg .a-pulse')).toBeVisible();
  const loops = await page
    .locator('.illus svg .a-pulse')
    .evaluate((el) => el.getAnimations().filter((x) => x.playState === 'running').length);
  expect(loops).toBeGreaterThan(0);
  // No travelling background in this mode.
  await expect(page.locator('.bg-bubbles')).toBeHidden();
  // Hover light exists only for a real pointer (touch tablets get the press ripple instead).
  if (!(await page.evaluate(() => matchMedia('(hover: hover)').matches))) return;
  await page.getByTestId('opt-0').hover();
  await expect
    .poll(() => page.getByTestId('opt-0').evaluate((el) => getComputedStyle(el, '::after').opacity))
    .toBe('1');
});

test('inactivity wipes the screen back to welcome', async ({ page }) => {
  test.skip(test.info().project.name !== 'tablet-landscape', 'Timing test runs once');
  test.setTimeout(80_000);
  await prepare(page);
  await page.getByTestId('start').click();
  await expect(page.getByTestId('consent-a')).toBeVisible();
  await expect(page.getByText(/kembali ke awal dalam/)).toBeVisible({ timeout: 25_000 });
  await expect(page.getByTestId('start')).toBeVisible({ timeout: 20_000 });
});

test('accessibility and no horizontal scroll on key screens', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await prepare(page, 'mild');
  const check = async (label: string) => {
    // Measure the settled screen: finite entrance fades must finish first (loops keep running).
    await page.waitForFunction(() =>
      document
        .getAnimations()
        .every((x) => x.playState !== 'running' || x.effect?.getComputedTiming().iterations === Infinity),
    );
    const a = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    const serious = a.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
    expect(
      serious.map((v) => `${label}: ${v.id} ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`),
    ).toEqual([]);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow, label).toBeLessThanOrEqual(1);
  };
  await check('welcome');
  await page.getByTestId('start').click();
  await check('consent');
  await page.getByTestId('consent-a').check();
  await page.getByTestId('consent-b').check();
  await page.getByTestId('consent-agree').click();
  await page.getByTestId('age-18-24').click();
  await check('question');
  await answerAll(page, [0, 1, 0, 1, 0, 0]);
  await expect(page.getByTestId('capture-hint')).toBeVisible({ timeout: 20_000 });
  await check('capture');
  await captureAngle(page);
  await captureAngle(page);
  await captureAngle(page);
  await expect(page.getByTestId('result')).toBeVisible({ timeout: 30_000 });
  await check('result');
  await page.getByTestId('record-outcome').click();
  await check('outcome');
});

test('admin: password login, dashboard, CSV export, kill switch', async ({ page }, info) => {
  test.skip(info.project.name === 'phone', 'Admin pages are used on a tablet or laptop');
  await page.goto('/admin');
  await page.getByTestId('admin-password').fill('wrong-password');
  await page.getByTestId('admin-login').click();
  await expect(page.getByText('Password salah.')).toBeVisible();
  await page.getByTestId('admin-password').fill(ADMIN_PASSWORD);
  await page.getByTestId('admin-login').click();
  await expect(page.getByTestId('outcomes-table').locator('tbody tr').first()).toBeVisible();
  await shot(page, info, '09-admin');
  const dl = page.waitForEvent('download');
  await page.getByTestId('export-csv').click();
  expect((await dl).suggestedFilename()).toMatch(/\.csv$/);
  await page.goto('/admin/leads');
  await expect(page.getByTestId('leads-table').locator('tbody tr').first()).toBeVisible();
  await shot(page, info, '10-leads');
  const leads = page.waitForEvent('download');
  await page.getByTestId('export-leads').click();
  expect((await leads).suggestedFilename()).toMatch(/Leads_.*\.csv$/);
  await page.goto('/admin/ai');
  await expect(page.getByTestId('ai-usage-table')).toBeVisible();
  await page.getByTestId('ai-kill-switch').uncheck();
  await expect(page.getByText('Tidak tersedia')).toBeVisible();
  await page.getByTestId('ai-kill-switch').check();
  await expect(page.getByText('Tersedia untuk DA.')).toBeVisible();
  await page.getByTestId('admin-logout').click();
  await expect(page.getByTestId('admin-password')).toBeVisible();
});
