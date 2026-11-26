/* Skin Barrier Check service worker (DECISIONS.md D010).
 * - App shell pages (/toko, /konsultasi): network first, cached copy when offline.
 * - Static files (Next chunks, assets, illustrations, MediaPipe runtime and model): cache first.
 * - API calls: never cached (customer data never enters the cache).
 */
const VERSION = 'sb-v1';
const STATIC = `${VERSION}-static`;
const PAGES = `${VERSION}-pages`;

const PRECACHE = [
  '/icon.svg',
  '/assets/logo-uriage.png',
  '/assets/hero-background.webp',
  '/assets/product-thermal.png',
  '/assets/product-serum.png',
  '/assets/product-gel.png',
  '/assets/product-bariederm.png',
  '/assets/product-hyseac-clean.png',
  '/assets/product-hyseac3.jpg',
  '/assets/product-depiderm.jpg',
  '/assets/product-xemose.png',
  '/illustrations/q1-tight.svg',
  '/illustrations/q2-redness.svg',
  '/illustrations/q3-sting.svg',
  '/illustrations/q4-flaking.svg',
  '/illustrations/q5-stress.svg',
  '/illustrations/q6-concern.svg',
  '/illustrations/profile-stable.svg',
  '/illustrations/profile-stressed.svg',
  '/illustrations/profile-fragile.svg',
];
/* Large files fetched in the background after install, so the photo step also works on a slow link. */
const LAZY = ['/vendor/mediapipe/wasm/vision_wasm_internal.js', '/vendor/mediapipe/wasm/vision_wasm_internal.wasm', '/vendor/mediapipe/face_landmarker.task'];
const SHELL_PAGES = ['/toko', '/konsultasi'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(STATIC)
      .then((c) => c.addAll(PRECACHE))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) if (!key.startsWith(VERSION)) await caches.delete(key);
      await self.clients.claim();
      const c = await caches.open(STATIC);
      for (const url of LAZY) {
        if (!(await c.match(url))) c.add(url).catch(() => {});
      }
    })(),
  );
});

function isStatic(url) {
  return (
    url.pathname.startsWith('/_next/static/') ||
    url.pathname.startsWith('/assets/') ||
    url.pathname.startsWith('/illustrations/') ||
    url.pathname.startsWith('/vendor/') ||
    url.pathname === '/icon.svg' ||
    url.pathname === '/manifest.webmanifest'
  );
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return;

  if (isStatic(url)) {
    event.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res.ok) caches.open(STATIC).then((c) => c.put(req, res.clone()));
            return res;
          }),
      ),
    );
    return;
  }

  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok && SHELL_PAGES.includes(url.pathname)) caches.open(PAGES).then((c) => c.put(url.pathname, res.clone()));
          return res;
        })
        .catch(async () => (await caches.match(url.pathname)) || (await caches.match('/konsultasi')) || Response.error()),
    );
  }
});
