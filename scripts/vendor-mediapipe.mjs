// Copies the MediaPipe Tasks Vision WASM runtime from node_modules into public/vendor/mediapipe/wasm,
// so the browser loads it from this server (no CDN at runtime). Verifies the committed model hash.
import { copyFileSync, mkdirSync, readdirSync, readFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';

const src = path.join('node_modules', '@mediapipe', 'tasks-vision', 'wasm');
const dst = path.join('public', 'vendor', 'mediapipe', 'wasm');
mkdirSync(dst, { recursive: true });
for (const f of readdirSync(src))
  if (f.startsWith('vision_wasm_internal.')) copyFileSync(path.join(src, f), path.join(dst, f));

const model = path.join('public', 'vendor', 'mediapipe', 'face_landmarker.task');
const EXPECTED = '64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff';
if (!existsSync(model)) throw new Error(`Missing ${model} (see docs/ASSETS.md)`);
const got = createHash('sha256').update(readFileSync(model)).digest('hex');
if (got !== EXPECTED) throw new Error(`Unexpected model hash ${got}`);
