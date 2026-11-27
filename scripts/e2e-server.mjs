// Builds the app with the e2e test hook (NEXT_PUBLIC_E2E=1) into .next-e2e and starts it.
// Used by playwright.config.ts only; the production build never contains the hook.
import { spawnSync, spawn } from 'node:child_process';

const env = {
  ...process.env,
  NEXT_PUBLIC_E2E: '1',
  NEXT_DIST_DIR: '.next-e2e',
  NEXT_TELEMETRY_DISABLED: '1',
};
if (!process.argv.includes('--no-build')) {
  const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx';
  const b = spawnSync(npx, ['next', 'build'], { env, stdio: 'inherit', shell: process.platform === 'win32' });
  if (b.status !== 0) process.exit(b.status ?? 1);
}
const child = spawn(process.execPath, ['scripts/start-standalone.mjs'], { env, stdio: 'inherit' });
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => child.kill(sig));
child.on('exit', (code) => process.exit(code ?? 0));
