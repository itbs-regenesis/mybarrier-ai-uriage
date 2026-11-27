import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { resetDatabase } from '../support/testServer';
import { E2E_DB, FAKE_VIDEO } from '../../playwright.config';

/**
 * Writes a synthetic camera video (YUV4MPEG2, 640x480, skin-toned noise texture, no face) for Chromium's
 * fake camera, so the real pixel checks (brightness, sharpness, colour cast) pass. Resets the e2e database.
 */
export function writeFakeVideo(file: string, w = 640, h = 480, frames = 6) {
  // Skin tone R190 G150 B125 in BT.601 YCbCr.
  const Y = 158;
  const U = 109;
  const V = 150;
  const header = Buffer.from(`YUV4MPEG2 W${w} H${h} F10:1 Ip A1:1 C420jpeg\n`);
  const parts: Buffer[] = [header];
  let seed = 12345;
  const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  for (let f = 0; f < frames; f++) {
    parts.push(Buffer.from('FRAME\n'));
    const y = Buffer.alloc(w * h);
    for (let i = 0; i < y.length; i++) y[i] = Math.max(0, Math.min(255, Math.round(Y + (rnd() - 0.5) * 26)));
    parts.push(y, Buffer.alloc((w / 2) * (h / 2), U), Buffer.alloc((w / 2) * (h / 2), V));
  }
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, Buffer.concat(parts));
}

export default async function globalSetup() {
  writeFakeVideo(FAKE_VIDEO);
  await resetDatabase(E2E_DB);
}
