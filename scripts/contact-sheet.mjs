// Renders all illustrations in three skin tones plus the profile visuals into one PNG for review.
//   node scripts/contact-sheet.mjs <output.png>
import { readFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

const names = ['q1-tight', 'q2-redness', 'q3-sting', 'q4-flaking', 'q5-stress', 'q6-concern'];
const profiles = ['profile-stable', 'profile-stressed', 'profile-fragile'];
const grads = ['#106f74,#0a9f9a', '#805f10,#c48a1c', '#8e3434,#c25558'];
const svg = (n) => readFileSync(`public/illustrations/${n}.svg`, 'utf8');
let html =
  '<html><body style="margin:0;background:#fff"><div style="display:grid;grid-template-columns:repeat(6,160px);gap:8px;padding:8px">';
for (const tone of ['#f3d2b5', '#d9a47a', '#9c6644'])
  for (const n of names) html += `<div style="--skin:${tone}">${svg(n)}</div>`;
profiles.forEach(
  (n, i) =>
    (html += `<div style="background:linear-gradient(155deg,${grads[i]});border-radius:16px">${svg(n)}</div>`),
);
html += '</div></body></html>';
const b = await chromium.launch({ channel: 'chromium' });
const p = await b.newPage({ viewport: { width: 1020, height: 700 } });
await p.setContent(html);
await p.screenshot({ path: process.argv[2] ?? 'contact-sheet.png', fullPage: true });
await b.close();
