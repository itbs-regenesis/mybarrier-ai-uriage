import { test, expect, type Page } from '@playwright/test';
import { syntheticLandmarks } from '../support/canonical';

/*
 * iPad report (2026-12-01): on an iPad only the profile card of the result showed; the face analysis,
 * routine, and products were missing. Safari on iPad is WebKit, which has no fake camera here, so the
 * camera is a synthetic canvas stream. The result is scrolled through like a person would, and every
 * section must become visible without any test help.
 */
const LANDMARKS = {
  front: syntheticLandmarks(0, 360, 480, 0.62),
  left: syntheticLandmarks(35, 360, 480, 0.62),
  right: syntheticLandmarks(-35, 360, 480, 0.62),
};

async function fakeCamera(page: Page) {
  await page.addInitScript(() => {
    // Playwright's WebKit on Windows has no media capture (no MediaStream, no captureStream). The camera is
    // faked at the element level: getUserMedia returns a stand-in stream, a video holding it reports a
    // playing 960x720 frame, and drawing that video draws a synthetic skin-toned canvas instead.
    const src = document.createElement('canvas');
    src.width = 960;
    src.height = 720;
    const sctx = src.getContext('2d')!;
    // Skin tone with sensor-like noise (the quality gate treats a noiseless frame as a beauty filter).
    const frames = [0, 1, 2].map(() => {
      const img = sctx.createImageData(src.width, src.height);
      for (let i = 0; i < img.data.length; i += 4) {
        const n = (Math.random() - 0.5) * 34;
        img.data[i] = 205 + n;
        img.data[i + 1] = 160 + n;
        img.data[i + 2] = 135 + n;
        img.data[i + 3] = 255;
      }
      return img;
    });
    let t = 0;
    const paint = () => {
      t++;
      sctx.putImageData(frames[t % 3]!, 0, 0);
    };
    paint();
    setInterval(paint, 50);
    const fakeStream = { getTracks: () => [{ stop() {} }], getVideoTracks: () => [{ stop() {} }] };
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia: async () => fakeStream, enumerateDevices: async () => [] },
    });
    type V = HTMLVideoElement & { __fake?: unknown };
    Object.defineProperty(HTMLMediaElement.prototype, 'srcObject', {
      configurable: true,
      get(this: V) {
        return this.__fake ?? null;
      },
      set(this: V, v: unknown) {
        this.__fake = v ?? undefined;
      },
    });
    const num = (name: 'readyState' | 'videoWidth' | 'videoHeight', fake: number) => {
      const proto = name === 'readyState' ? HTMLMediaElement.prototype : HTMLVideoElement.prototype;
      const d = Object.getOwnPropertyDescriptor(proto, name)!;
      Object.defineProperty(proto, name, {
        configurable: true,
        get(this: V) {
          return this.__fake ? fake : d.get!.call(this);
        },
      });
    };
    num('readyState', 4);
    num('videoWidth', 960);
    num('videoHeight', 720);
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function (this: V) {
      return this.__fake ? Promise.resolve() : play.call(this);
    };
    const draw = CanvasRenderingContext2D.prototype.drawImage;
    CanvasRenderingContext2D.prototype.drawImage = function (
      this: CanvasRenderingContext2D,
      ...a: unknown[]
    ) {
      if (a[0] instanceof HTMLVideoElement && (a[0] as V).__fake) a[0] = src;
      return (draw as (...x: unknown[]) => void).apply(this, a);
    } as typeof draw;
  });
}

async function scrollThroughResult(page: Page, shot: string) {
  test.setTimeout(150_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await fakeCamera(page);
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
  for (let i = 0; i < 3; i++) {
    await expect(page.getByTestId('shutter')).toBeEnabled({ timeout: 30_000 });
    await page.getByTestId('shutter').click();
    await expect(page.getByTestId('use-photo')).toBeEnabled();
    await page.getByTestId('use-photo').click();
  }
  await expect(page.getByTestId('result')).toBeVisible({ timeout: 30_000 });
  // Scroll down the way a finger does, a screen at a time.
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  const vh = page.viewportSize()!.height;
  for (let y = 0; y <= height; y += Math.round(vh * 0.6)) {
    // Mobile WebKit has no wheel events; a script scroll fires the same scroll and intersection updates.
    await page.evaluate((dy) => window.scrollBy(0, dy), Math.round(vh * 0.6));
    await page.waitForTimeout(250);
  }
  await page.waitForTimeout(1000);
  const hidden = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('.result .reveal')]
      .filter((e) => Number(getComputedStyle(e).opacity) < 0.9)
      .map((e) => `${e.tagName.toLowerCase()}.${e.className} ${e.getAttribute('aria-labelledby') ?? ''}`),
  );
  await page.screenshot({
    path: `test-results/ipad-${test.info().project.name}-${shot}.jpg`,
    fullPage: true,
    type: 'jpeg',
    quality: 60,
  });
  expect(errors, 'no page errors').toEqual([]);
  expect(hidden, 'sections still hidden after scrolling').toEqual([]);
  await expect(page.locator('#face-h')).toBeVisible();
  await expect(page.locator('#reco-h')).toBeVisible();
}

test('iPad: every result section appears while scrolling', async ({ page }) => {
  await scrollThroughResult(page, 'normal');
});

test('iPad: sections still appear when the IntersectionObserver never fires (D111)', async ({ page }) => {
  await page.addInitScript(() => {
    // A browser whose observer never reports an intersection.
    class Silent {
      observe() {}
      unobserve() {}
      disconnect() {}
      takeRecords() {
        return [];
      }
    }
    (window as unknown as { IntersectionObserver: unknown }).IntersectionObserver = Silent;
  });
  await scrollThroughResult(page, 'silent-observer');
});
