import { defineConfig, devices } from '@playwright/test';
import path from 'node:path';

/**
 * End-to-end tests (prompt 12.1) against a production build with the mock AI provider, on its own
 * database (skinbarrier_e2e on the dev PostgreSQL: `npm run db:dev:up`). The camera is Chromium's fake
 * device fed with a synthetic skin-toned video (no face); MediaPipe is stubbed with synthetic landmarks
 * from the canonical face model, which only the NEXT_PUBLIC_E2E build accepts.
 */
const PORT = 3102;
export const E2E_DB = 'skinbarrier_e2e';
const DB_HOST = process.env.TEST_DB_HOST ?? '127.0.0.1:5433';
export const FAKE_VIDEO = path.resolve('test-results', 'fake-skin.y4m');

const chromiumArgs = [
  '--use-fake-ui-for-media-stream',
  '--use-fake-device-for-media-stream',
  `--use-file-for-fake-video-capture=${FAKE_VIDEO}`,
];

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 90_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  globalSetup: './tests/e2e/global-setup.ts',
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'retain-on-failure',
    permissions: ['camera'],
    launchOptions: { args: chromiumArgs },
  },
  projects: [
    // Samsung Galaxy Tab class screens (about 1280x800 CSS px) in both orientations, and a small phone.
    {
      name: 'tablet-landscape',
      testIgnore: /(pdf|responsive|ipad)\.spec\.ts/,
      use: {
        ...devices['Desktop Chrome'],
        channel: 'chromium',
        viewport: { width: 1280, height: 800 },
        hasTouch: true,
      },
    },
    {
      name: 'tablet-portrait',
      testIgnore: /(pdf|responsive|ipad)\.spec\.ts/,
      use: {
        ...devices['Desktop Chrome'],
        channel: 'chromium',
        viewport: { width: 800, height: 1280 },
        hasTouch: true,
      },
    },
    {
      name: 'phone',
      testIgnore: /ipad\.spec\.ts/,
      use: { ...devices['Pixel 7'], channel: 'chromium', viewport: { width: 360, height: 780 } },
    },
    // iPhone (every iPhone browser is WebKit): no fake camera, so only the PDF check runs here.
    {
      name: 'iphone-webkit',
      testMatch: /pdf\.spec\.ts/,
      use: { ...devices['iPhone 13'], permissions: [], launchOptions: { args: [] } },
    },
    // iPad (Safari is WebKit) in both orientations, with a synthetic canvas camera (ipad.spec.ts).
    {
      name: 'ipad-webkit',
      testMatch: /ipad\.spec\.ts/,
      use: { ...devices['iPad (gen 7)'], permissions: [], launchOptions: { args: [] } },
    },
    {
      name: 'ipad-webkit-landscape',
      testMatch: /ipad\.spec\.ts/,
      use: { ...devices['iPad Pro 11 landscape'], permissions: [], launchOptions: { args: [] } },
    },
  ],
  webServer: {
    command: `node scripts/e2e-server.mjs${process.env.E2E_NO_BUILD ? ' --no-build' : ''}`,
    url: `http://localhost:${PORT}/api/health`,
    timeout: 600_000,
    reuseExistingServer: false,
    stdout: 'ignore',
    stderr: 'pipe',
    env: {
      PORT: String(PORT),
      HOSTNAME: '127.0.0.1',
      NODE_ENV: 'production',
      APP_URL: `http://localhost:${PORT}`,
      APP_SECRET: 'e2e-secret-0123456789abcdefghijklmnopqrstuvwxyz',
      DATABASE_URL: `postgres://skinbarrier_app:devapp@${DB_HOST}/${E2E_DB}`,
      AI_PROVIDER: 'mock',
      INACTIVITY_TIMEOUT_SECONDS: '30',
      LOG_LEVEL: 'error',
      TRUSTED_PROXY: 'none',
      ADMIN_PASSWORD: 'admin-test-password-123',
      EMAIL_PROVIDER: 'mock',
    },
  },
});
