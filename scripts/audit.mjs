// Runs `npm audit` for production dependencies. A user-level npm `allow-scripts` setting makes npm refuse
// project-scoped commands on some machines, so it is cleared for this one call (it only affects installs).
import { spawnSync } from 'node:child_process';

const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const r = spawnSync(npm, ['audit', '--omit=dev', '--audit-level=high'], {
  stdio: 'inherit',
  shell: process.platform === 'win32',
  env: { ...process.env, npm_config_allow_scripts: '' },
});
process.exit(r.status ?? 1);
