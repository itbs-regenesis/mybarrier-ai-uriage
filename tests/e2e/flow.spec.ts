import { test, expect, type Page, type TestInfo } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import postgres from 'postgres';
import { syntheticLandmarks } from '../support/canonical';
import { PASSWORDS, urls } from '../support/testServer';
import { E2E_DB } from '../../playwright.config';

const LANDMARKS = {
  front: syntheticLandmarks(0, 640, 480, 0.6),
  left: syntheticLandmarks(35, 640, 480, 0.6),
  right: syntheticLandmarks(-35, 640, 480, 0.6),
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

async function shot(page: Page, info: TestInfo, name: string) {
  await page.screenshot({
    path: `docs/screenshots/${info.project.name}-${name}.jpg`,
    type: 'jpeg',
    quality: 70,
    fullPage: true,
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
}

async function loginAndStart(page: Page, user: 'da1' | 'admin' = 'da1') {
  await page.goto('/masuk');
  await page.getByLabel('Nama pengguna').fill(user);
  await page.getByLabel('Kata sandi').fill(PASSWORDS[user]);
  await page.getByTestId('login-submit').click();
  await page.waitForURL('**/toko');
  if (user === 'da1') {
    await expect(page.getByTestId('draft-banner')).toBeVisible();
    await page.getByTestId('start-consultation').click();
    await page.waitForURL('**/konsultasi');
  }
}

async function consentAndAge(page: Page, opts: { b: boolean; age?: string }) {
  await page.getByTestId('start').click();
  await expect(page.getByRole('heading', { name: 'Persetujuan Anda' })).toBeVisible();
  await page.getByTestId('consent-a').check();
  if (opts.b) {
    await page.getByTestId('consent-b').check();
    await page.getByTestId('consent-agree').click();
  } else {
    await page.getByTestId('consent-no-photo').click();
  }
  await page.getByTestId(`age-${opts.age ?? '25-34'}`).click();
}

async function answerAll(page: Page, answers: number[]) {
  for (let i = 0; i < answers.length; i++) {
    await expect(page.getByText(`Pertanyaan ${i + 1} dari 6`)).toBeVisible();
    await page.getByTestId(`opt-${answers[i]}`).click();
  }
  await expect(page.getByRole('heading', { name: 'Tambahkan analisis foto?' })).toBeVisible();
}

async function captureAngle(page: Page) {
  await expect(page.getByTestId('shutter')).toBeEnabled({ timeout: 30_000 });
  await page.getByTestId('shutter').click();
  await expect(page.getByTestId('use-photo')).toBeEnabled();
  await page.getByTestId('use-photo').click();
}

test('happy path with three photos: overlay, result infographic, PNG download, outcome', async ({
  page,
}, info) => {
  await prepare(page, 'severe');
  await loginAndStart(page);
  await shot(page, info, '01-welcome');
  const before = await count('consultations');
  await page.getByTestId('start').click();
  await shot(page, info, '02-consent');
  await page.getByTestId('consent-a').check();
  await page.getByTestId('consent-b').check();
  await page.getByTestId('consent-agree').click();
  await page.getByTestId('age-25-34').click();
  await expect(page.getByText('Pertanyaan 1 dari 6')).toBeVisible();
  await shot(page, info, '03-question');
  await answerAll(page, [1, 1, 1, 1, 0, 0]);
  await page.getByTestId('photo-add').click();
  await expect(page.getByTestId('capture-hint')).toBeVisible();
  await shot(page, info, '04-capture');
  await captureAngle(page);
  await captureAngle(page);
  await captureAngle(page);

  const result = page.getByTestId('result');
  await expect(result).toBeVisible({ timeout: 30_000 });
  // Questionnaire 4 = Stable; the severe mock photo raises it by exactly one level.
  await expect(page.getByTestId('profile-card')).toHaveAttribute('data-profile', 'stressed');
  await expect(page.getByTestId('key-findings').locator('li')).not.toHaveCount(0);
  await expect(page.locator('.photo-tile')).toHaveCount(3);
  await expect(page.getByTestId('comparison-table')).toContainText('Indikasi tambahan');
  await expect(page.getByTestId('disclaimer')).toContainText('bukan diagnosis medis');
  await expect(page.getByTestId('deletion-code')).toHaveText(/^[0-9A-Z]{4} [0-9A-Z]{4}$/);
  await shot(page, info, '05-result-photo');
  await page.getByTestId('overlay-toggle').uncheck();
  await page.getByTestId('overlay-toggle').check();

  const download = page.waitForEvent('download');
  await page.getByTestId('download-png').click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^Skin_Barrier_Check_\d{4}-\d{2}-\d{2}\.png$/);
  if (info.project.name === 'tablet')
    await file.saveAs('docs/screenshots/tablet-06-infographic-download.png');

  await page.getByTestId('record-outcome').click();
  await page.getByTestId('purchase-yes').click();
  await page.getByTestId('sku-2').click();
  await page.getByTestId('basket').fill('455000');
  await page.getByTestId('reward').selectOption('SAMPLE');
  await shot(page, info, '07-outcome');
  await page.getByTestId('outcome-save').click();
  await expect(page.getByText('Hasil konsultasi tersimpan.')).toBeVisible();

  expect(await count('consultations')).toBe(before + 1);
  const row =
    await sql`select c.status, r.basis, r.final_profile, o.basket_idr from consultations c join results r on r.consultation_id = c.id join outcomes o on o.consultation_id = c.id order by c.started_at desc limit 1`;
  expect(row[0]).toMatchObject({
    status: 'completed',
    basis: 'questionnaire_and_photo',
    final_profile: 'stressed',
    basket_idr: 455000,
  });
  expect(
    await count(
      'photo_analyses where consultation_id = (select id from consultations order by started_at desc limit 1)',
    ),
  ).toBe(3);

  await page.getByTestId('back-to-start').click();
  await expect(page.getByTestId('start')).toBeVisible();
});

test('questionnaire-only path', async ({ page }, info) => {
  await prepare(page);
  await loginAndStart(page);
  await consentAndAge(page, { b: false });
  await answerAll(page, [3, 3, 3, 3, 3, 1]);
  await page.getByTestId('photo-skip').click();
  await expect(page.getByTestId('profile-card')).toHaveAttribute('data-profile', 'fragile');
  await expect(page.getByTestId('basis-note')).toContainText('hanya dari jawaban kuesioner');
  await expect(page.locator('.photo-tile')).toHaveCount(0);
  await expect(page.getByTestId('products').locator('[data-sku]')).toHaveCount(3);
  await expect(page.getByTestId('products').locator('[data-sku="bariederm"]')).toBeVisible();
  await shot(page, info, '08-result-questionnaire');
});

test('declining consent stores nothing', async ({ page }) => {
  await prepare(page);
  await loginAndStart(page);
  const before = [await count('consultations'), await count('consent_records')];
  await page.getByTestId('start').click();
  await page.getByTestId('consent-decline').click();
  await expect(page.getByRole('heading', { name: 'Terima kasih' })).toBeVisible();
  expect([await count('consultations'), await count('consent_records')]).toEqual(before);
});

test('under 18 ends politely and stores nothing', async ({ page }) => {
  await prepare(page);
  await loginAndStart(page);
  const before = [await count('consultations'), await count('consent_records')];
  await page.getByTestId('start').click();
  await page.getByTestId('consent-a').check();
  await page.getByTestId('consent-agree').click();
  await page.getByTestId('age-under18').click();
  await expect(page.getByText('18 tahun ke atas')).toBeVisible();
  await page.waitForTimeout(500);
  expect([await count('consultations'), await count('consent_records')]).toEqual(before);
});

test('AI failure falls back to the questionnaire result', async ({ page }) => {
  await prepare(page, 'error');
  await loginAndStart(page);
  await consentAndAge(page, { b: true });
  await answerAll(page, [0, 0, 0, 0, 0, 2]);
  await page.getByTestId('photo-add').click();
  await captureAngle(page);
  await page.getByTestId('skip-angle').click();
  await page.getByTestId('skip-angle').click();
  await expect(page.getByTestId('basis-note')).toContainText('Analisis foto belum berhasil', {
    timeout: 30_000,
  });
  await expect(page.getByTestId('profile-card')).toHaveAttribute('data-profile', 'stable');
  await expect(page.getByTestId('products').locator('[data-sku="depiderm"]')).toBeVisible();
});

test('offline: questionnaire-only consultation and outcome queue, then sync', async ({ page, context }) => {
  await prepare(page);
  await loginAndStart(page);
  const before = await count('consultations where offline = true');
  await page.getByTestId('start').click();
  await page.getByTestId('consent-a').check();
  await page.getByTestId('consent-no-photo').click();
  await context.setOffline(true);
  await page.getByTestId('age-45-54').click();
  await answerAll(page, [2, 1, 2, 1, 2, 3]);
  await expect(page.getByText('memerlukan koneksi internet')).toBeVisible();
  await page.getByTestId('photo-skip').click();
  await expect(page.getByTestId('profile-card')).toHaveAttribute('data-profile', 'stressed');
  await expect(page.getByText('Hasil ini disimpan di perangkat')).toBeVisible();
  await page.getByTestId('record-outcome').click();
  await page.getByTestId('purchase-no').click();
  await page.getByTestId('outcome-save').click();
  await expect(page.getByText('Tersimpan di perangkat')).toBeVisible();
  await expect(page.getByTestId('pending-sync')).toBeVisible();
  // The extra top bar chip must not widen the page on a 360 px phone.
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
  ).toBeLessThanOrEqual(1);
  await context.setOffline(false);
  await expect(page.getByTestId('pending-sync')).toBeHidden({ timeout: 30_000 });
  expect(await count('consultations where offline = true')).toBe(before + 1);
  const row =
    await sql`select r.final_profile, o.purchase from consultations c join results r on r.consultation_id = c.id join outcomes o on o.consultation_id = c.id where c.offline order by c.started_at desc limit 1`;
  expect(row[0]).toMatchObject({ final_profile: 'stressed', purchase: false });
});

test('inactivity wipes the screen back to welcome', async ({ page }) => {
  test.skip(test.info().project.name === 'phone', 'Timing test runs once');
  test.setTimeout(80_000);
  await prepare(page);
  await loginAndStart(page);
  await page.getByTestId('start').click();
  await expect(page.getByRole('heading', { name: 'Persetujuan Anda' })).toBeVisible();
  await expect(page.getByText(/kembali ke awal dalam/)).toBeVisible({ timeout: 25_000 });
  await expect(page.getByTestId('start')).toBeVisible({ timeout: 20_000 });
});

test('no horizontal scroll at 360 px and no serious accessibility violations', async ({ page }) => {
  // Reduced motion: checks the no-animation path and measures colours after, not during, a fade-in.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await prepare(page);
  await loginAndStart(page);
  const check = async (label: string) => {
    const a = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    const serious = a.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
    expect(serious.map((v) => `${label}: ${v.id} ${v.nodes.length}`)).toEqual([]);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow, label).toBeLessThanOrEqual(1);
  };
  await check('welcome');
  await page.getByTestId('start').click();
  await check('consent');
  await page.getByTestId('consent-a').check();
  await page.getByTestId('consent-no-photo').click();
  await page.getByTestId('age-18-24').click();
  await check('question');
  await answerAll(page, [0, 1, 0, 1, 0, 0]);
  await page.getByTestId('photo-skip').click();
  await expect(page.getByTestId('result')).toBeVisible();
  await check('result');
  await page.getByTestId('record-outcome').click();
  await check('outcome');
});

test('admin dashboard, CSV export, and AI kill switch', async ({ page }, info) => {
  test.skip(info.project.name === 'phone', 'Admin pages are used on a tablet or laptop');
  await loginAndStart(page, 'admin');
  await page.goto('/admin');
  await expect(page.getByTestId('outcomes-table').locator('tbody tr').first()).toBeVisible();
  await shot(page, info, '09-admin');
  const dl = page.waitForEvent('download');
  await page.getByTestId('export-csv').click();
  expect((await dl).suggestedFilename()).toMatch(/\.csv$/);
  await page.goto('/admin/ai');
  await expect(page.getByTestId('ai-usage-table')).toBeVisible();
  await page.getByTestId('ai-kill-switch').uncheck();
  await expect(page.getByText('Tidak tersedia')).toBeVisible();
  await page.getByTestId('ai-kill-switch').check();
  await expect(page.getByText('Tersedia untuk DA.')).toBeVisible();
  const a = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(a.violations.filter((v) => v.impact === 'critical').map((v) => v.id)).toEqual([]);
});
