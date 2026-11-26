// Starts the production build locally (and for Playwright): the standalone server needs the static
// files, public assets, and versioned prompts next to it, as the Dockerfile arranges in the image.
import { cpSync, existsSync } from 'node:fs';
import { spawn } from 'node:child_process';
import path from 'node:path';

const dist = process.env.NEXT_DIST_DIR || '.next';
const root = path.join(dist, 'standalone');
if (!existsSync(path.join(root, 'server.js'))) throw new Error('Run `npm run build` first');
cpSync(path.join(dist, 'static'), path.join(root, dist, 'static'), { recursive: true });
cpSync('public', path.join(root, 'public'), { recursive: true });
cpSync('prompts', path.join(root, 'prompts'), { recursive: true });
const child = spawn(process.execPath, ['server.js'], {
  cwd: root,
  stdio: 'inherit',
  env: { ...process.env, PORT: process.env.PORT ?? '3100', HOSTNAME: process.env.HOSTNAME ?? '127.0.0.1' },
});
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => child.kill(sig));
child.on('exit', (code) => process.exit(code ?? 0));
