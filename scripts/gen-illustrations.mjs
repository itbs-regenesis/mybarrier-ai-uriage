// Generates the original SVG illustrations in public/illustrations/ (prompt section 7).
// One flat style in the Uriage blue and aqua palette; skin uses var(--skin) so three tone variants
// (--skin-1, --skin-2, --skin-3) can be selected by CSS. No stock art, no real faces, no third-party figures.
//   node scripts/gen-illustrations.mjs
import { mkdirSync, writeFileSync } from 'node:fs';

const NAVY = '#0B2242';
const BLUE = '#003A8C';
const AQUA = '#3DBBEE';
const SKIN = 'var(--skin, #d9a47a)';
const LINE = `stroke="${NAVY}" stroke-width="3" fill="none" stroke-linecap="round" stroke-linejoin="round"`;

const bg = `<circle cx="100" cy="100" r="96" fill="#E6F5FC"/>`;
const shoulders = `<path d="M40 200C44 174 68 164 100 164s56 10 60 36z" fill="${AQUA}" opacity=".45"/><path d="M80 170c0-10 4-16 4-22h32c0 6 4 12 4 22z" fill="${SKIN}"/>`;
const head = `<ellipse cx="100" cy="94" rx="45" ry="55" fill="${SKIN}"/>`;
const hair = `<path d="M55 92C51 52 74 34 100 34s49 18 45 58c-6-24-22-35-45-33-23-2-39 9-45 33z" fill="${NAVY}"/>`;
const eyes = `<path d="M77 95q7-5 13 0M110 95q7-5 13 0" ${LINE}/>`;
const nose = `<path d="M100 101q-4 11 3 13" stroke="#6b3f26" stroke-opacity=".45" stroke-width="2.5" fill="none" stroke-linecap="round"/>`;
const smile = `<path d="M88 126q12 8 24 0" stroke="#7a3b2e" stroke-width="3" fill="none" stroke-linecap="round"/>`;
const flat = `<path d="M89 127h22" stroke="#7a3b2e" stroke-width="3" fill="none" stroke-linecap="round"/>`;
const face = (mouth = smile) => `${shoulders}${head}${hair}${eyes}${nose}${mouth}`;
const wrap = (body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><g id="art">${bg}${body}</g></svg>\n`;

const files = {
  // Q1: skin feels tight after cleansing: tension lines on the cheeks, outward pull arrows, a water drop.
  'q1-tight': wrap(
    face(flat) +
      `<path class="a-pulse" d="M66 104q5 3 10 0M64 112q6 3 12 0M124 104q5 3 10 0M124 112q6 3 12 0" stroke="${BLUE}" stroke-width="2.5" fill="none" stroke-linecap="round"/>` +
      `<path class="a-pull-l" d="M46 108H26m5-6-5 6 5 6" ${LINE.replace(NAVY, BLUE)}/><path class="a-pull-r" d="M154 108h20m-5-6 5 6-5 6" ${LINE.replace(NAVY, BLUE)}/>` +
      `<path class="a-drop" d="M150 46c0 0-9 11-9 17a9 9 0 0 0 18 0c0-6-9-17-9-17z" fill="${AQUA}"/>`,
  ),
  // Q2: redness, heat, itch: red tinted cheeks and heat waves.
  'q2-redness': wrap(
    face() +
      `<ellipse class="a-glow" cx="74" cy="114" rx="13" ry="9" fill="#E05A5A" opacity=".55"/><ellipse class="a-glow" cx="126" cy="114" rx="13" ry="9" fill="#E05A5A" opacity=".55"/>` +
      `<path class="a-rise" d="M60 30q-6 8 0 16t0 16M100 18q-6 8 0 16t0 16M140 30q-6 8 0 16t0 16" stroke="#E05A5A" stroke-width="3" fill="none" stroke-linecap="round" opacity=".8"/>`,
  ),
  // Q3: products sting: a dropper above the cheek, a drop, and small sparks.
  'q3-sting': wrap(
    face(flat) +
      `<rect x="138" y="38" width="16" height="30" rx="5" fill="${BLUE}"/><rect x="142" y="68" width="8" height="18" rx="3" fill="#FFFFFF" stroke="${BLUE}" stroke-width="2"/>` +
      `<path class="a-drip" d="M146 92c0 0-5 6-5 9a5 5 0 0 0 10 0c0-3-5-9-5-9z" fill="${AQUA}"/>` +
      `<ellipse cx="128" cy="114" rx="11" ry="7" fill="#E05A5A" opacity=".45"/>` +
      `<path class="a-spark" d="M150 112l8-4M152 122l9 2M144 130l5 7" stroke="#E05A5A" stroke-width="3" stroke-linecap="round"/>`,
  ),
  // Q4: dry, rough, or flaking areas: small flakes on cheeks and chin.
  'q4-flaking': wrap(
    face() +
      `<g class="a-flakes" fill="#FFFFFF" stroke="#8A6A55" stroke-width="1.2" opacity=".95"><path d="M66 106l6-3 3 5-6 3z"/><path d="M78 116l5-2 2 4-5 2z"/><path d="M70 122l4-1 1 3-4 1z"/><path d="M124 104l6 2-2 5-6-2z"/><path d="M132 116l4 3-3 3-4-3z"/><path d="M95 138l5-2 2 4-5 2z"/><path d="M104 141l4 1-1 4-4-1z"/></g>` +
      `<path d="M40 150l4 6M160 150l-4 6M34 132l6 2M166 132l-6 2" stroke="${BLUE}" stroke-width="2" stroke-linecap="round" opacity=".6"/>`,
  ),
  // Q5: recent stress: sun, air-conditioning airflow, and a new skincare bottle around the face.
  'q5-stress': wrap(
    face(flat) +
      `<g class="a-spin"><circle cx="38" cy="44" r="12" fill="#F2B544"/><path d="M38 22v6M38 60v6M16 44h6M54 44h6M23 29l4 4M49 55l4 4M23 59l4-4M49 33l4-4" stroke="#F2B544" stroke-width="3" stroke-linecap="round"/></g>` +
      `<rect x="138" y="22" width="44" height="16" rx="4" fill="#FFFFFF" stroke="${BLUE}" stroke-width="2.5"/><path class="a-wind" d="M144 46q6 6 0 12M158 46q6 6 0 12M172 46q6 6 0 12" stroke="${AQUA}" stroke-width="3" fill="none" stroke-linecap="round"/>` +
      `<g class="a-bob"><rect x="150" y="136" width="22" height="34" rx="6" fill="${BLUE}"/><rect x="155" y="128" width="12" height="10" rx="3" fill="${AQUA}"/><path d="M155 150h12" stroke="#FFFFFF" stroke-width="3" stroke-linecap="round"/></g>`,
  ),
  // Q6: main concern: four simple icons (barrier shield, blemish dots, dark spot, dry drop).
  'q6-concern': wrap(
    `<g class="a-pop a-pop-1"><rect x="30" y="30" width="64" height="64" rx="18" fill="#FFFFFF"/><path d="M62 42l18 7v13c0 12-8 20-18 24-10-4-18-12-18-24V49z" fill="${BLUE}"/></g>` +
      `<g class="a-pop a-pop-2"><rect x="106" y="30" width="64" height="64" rx="18" fill="#FFFFFF"/><circle cx="125" cy="55" r="7" fill="#E05A5A"/><circle cx="148" cy="66" r="5" fill="#E05A5A" opacity=".8"/><circle cx="133" cy="76" r="4" fill="#E05A5A" opacity=".7"/></g>` +
      `<g class="a-pop a-pop-3"><rect x="30" y="106" width="64" height="64" rx="18" fill="#FFFFFF"/><circle cx="62" cy="138" r="18" fill="${SKIN}"/><circle cx="56" cy="134" r="6" fill="#6b3f26" opacity=".75"/><circle cx="69" cy="144" r="4" fill="#6b3f26" opacity=".55"/></g>` +
      `<g class="a-pop a-pop-4"><rect x="106" y="106" width="64" height="64" rx="18" fill="#FFFFFF"/><path d="M138 118c0 0-14 17-14 26a14 14 0 0 0 28 0c0-9-14-26-14-26z" fill="${AQUA}"/><path d="M130 148l5-3M142 150l4 3" stroke="#FFFFFF" stroke-width="2.5" stroke-linecap="round"/></g>`,
  ),
};

// Profile visuals: a skin barrier "wall" metaphor, white on the coloured profile card.
const brick = (x, y, w = 36, h = 18, extra = '') =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="3" fill="#FFFFFF" ${extra}/>`;
function wall(shift = () => [0, 0], opacity = () => 1) {
  let out = '';
  const rows = [52, 74, 96, 118, 140];
  rows.forEach((y, r) => {
    const offset = r % 2 ? 22 : 2;
    for (let i = 0; i < 4; i++) {
      const [dx, dy] = shift(r, i);
      out += brick(offset + 18 + i * 40 + dx, y + dy, 36, 18, `opacity="${opacity(r, i)}"`);
    }
  });
  return out;
}
const pwrap = (body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><g id="art">${body}</g></svg>\n`;
Object.assign(files, {
  'profile-stable': pwrap(
    wall(
      () => [0, 0],
      () => 0.95,
    ) +
      `<path d="M100 18l30 12v14c0 4-1 6-2 8H72c-1-2-2-4-2-8V30z" fill="#FFFFFF" opacity=".9"/><path d="M88 34l8 8 16-14" stroke="#106f74" stroke-width="4" fill="none" stroke-linecap="round" stroke-linejoin="round"/>` +
      `<path d="M20 172h160" stroke="#FFFFFF" stroke-width="4" stroke-linecap="round" opacity=".7"/>`,
  ),
  'profile-stressed': pwrap(
    wall(
      (r, i) => [(r + i) % 3 === 0 ? 3 : 0, (r * i) % 4 === 1 ? 2 : 0],
      (r, i) => ((r + i) % 4 === 0 ? 0.6 : 0.92),
    ) +
      `<path d="M150 22l3 9 9 3-9 3-3 9-3-9-9-3 9-3z" fill="#FFFFFF" opacity=".9"/><path d="M40 30q8-6 16 0t16 0" stroke="#FFFFFF" stroke-width="3" fill="none" stroke-linecap="round" opacity=".85"/>` +
      `<path d="M20 172h160" stroke="#FFFFFF" stroke-width="4" stroke-linecap="round" opacity=".7"/>`,
  ),
  'profile-fragile': pwrap(
    wall(
      (r, i) => [(r + i) % 2 ? 4 : -3, (r + i) % 3 === 0 ? 4 : 0],
      (r, i) => ((r * 3 + i) % 5 === 0 ? 0.35 : 0.85),
    ) +
      `<path d="M104 40l-8 22 10 10-12 24 9 12-11 30" stroke="#8e3434" stroke-width="4" fill="none" stroke-linecap="round" stroke-linejoin="round"/>` +
      `<path d="M150 150l8 6M44 160l10-3" stroke="#FFFFFF" stroke-width="3" stroke-linecap="round" opacity=".8"/>` +
      `<path d="M20 172h160" stroke="#FFFFFF" stroke-width="4" stroke-linecap="round" opacity=".7"/>`,
  ),
});

mkdirSync('public/illustrations', { recursive: true });
const manifest = {};
for (const [name, svg] of Object.entries(files)) {
  writeFileSync(`public/illustrations/${name}.svg`, svg);
  manifest[name] = { file: `/illustrations/${name}.svg`, bytes: Buffer.byteLength(svg) };
  if (Buffer.byteLength(svg) > 15 * 1024) throw new Error(`${name} exceeds 15 KB`);
}
writeFileSync('public/illustrations/manifest.json', JSON.stringify(manifest, null, 2) + '\n');
console.log(manifest);
