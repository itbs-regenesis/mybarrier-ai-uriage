# Final report: URIAGE Skin Barrier Check, Phases 0 to 7

Date: 2026-11-26. Branch `develop` (commits `0de2db9`, `3bcb118`, `80b11e3` and this report). `main` holds only the initial commit; merging `develop` into `main` is left to the owner.

The owner asked for all phases to run back to back with one report at the end. Format follows prompt section 15.

## 1. What was built

A complete, deployable web app in `skin-barrier-app/` (230 tracked files, about 9,300 lines of TypeScript in `src/`):

- **Consultation flow** (tablet and phone): welcome; layered consent with A and B and a decline path (hard gate, nothing stored before consent A); age gate (under 18 ends with nothing stored); six questions in formal Indonesian with original SVG illustrations in three skin tones and auto-advance; optional guided capture of front, left, and right with live MediaPipe quality checks and Indonesian hints, retake per angle, upload fallback, 1024 px JPEG with EXIF removed; analysis with a 25 second limit and automatic questionnaire-only fallback; infographic result; outcome form; inactivity wipe.
- **Result infographic** modelled on the expected-output PNG: profile badge and wall visual, annotated photos (region polygons from landmarks, numbered callouts, overlay toggle), Key Findings, area-by-area table (questionnaire and photo bases), comparison table (questionnaire vs photo vs final), overall impression, URIAGE products with morning and evening routine, DA tip, next steps, timeline, disclaimer, deletion code; PNG download on the client and a print stylesheet.
- **Domain logic** (pure, tested): scoring v2 with the exact prototype thresholds; conservative photo fusion (photo raises at most one level, never lowers, ignored when quality or confidence is insufficient); the prototype's recommendation mapping including its photo override, reproduced exactly; routine builder; findings and region geometry; quality gate; diagnostic blocklist; CSV; deletion codes.
- **AI layer**: provider interface with a deterministic mock (all severities and failure modes) and a Gemini provider (official SDK, structured JSON output, media resolution, thinking level), versioned prompt, validation and sanitisation, one retry on invalid JSON or transient errors, cost ledger, daily cap, monthly budget stop, admin kill switch.
- **Backend**: PostgreSQL 18 schema with migrations, two database roles, append-only audit log, consent versioning with SHA-256, argon2id sessions, CSRF, rate limits, roles and ownership, idempotent outcomes, offline sync, erasure by code or id, retention purge with optional aggregates.
- **Admin**: summary with filters, paginated table, CSV export (BOM, agreed columns), users, stores, products (active and description), AI usage and kill switch, deletion, audit log.
- **Offline and PWA**: IndexedDB outbox with idempotency, service worker caching the shell, illustrations, and MediaPipe.
- **Packaging**: multi-stage non-root Dockerfile, Compose stack (db, migrate, app, backup, optional Caddy or Cloudflare Tunnel), backup and restore scripts; verified locally with `docker compose up`.
- **Evaluation harness** (`eval/`) for the real model with a paid-call guard.
- **Documentation**: CLAUDE.md, README, PLAN, REFERENCE_EXTRACT (with translations for CMP), DECISIONS (D001 to D066), OPEN_ITEMS (O01 to O25), ARCHITECTURE, API, PRIVACY (with security checklist), DEPLOY, EVALUATION, ASSETS, RUNBOOK_DA (Indonesian).

## 2. How to run

```bash
cd skin-barrier-app
npm ci
npm run db:dev:up
# set APP_URL, APP_SECRET, DATABASE_URL, MIGRATOR_DATABASE_URL (README quick start)
npm run db:migrate && npm run db:seed -- --fixtures
npm run admin:create -- --username admin
npm run dev                                   # http://localhost:3100

npm run check                                 # lint, format, typecheck, unit tests, audit
npm run build && npm run test:integration     # API tests on the production build
npm run test:e2e                              # Playwright, tablet and phone
```

Production: `docs/DEPLOY.md` (`docker compose --env-file .env up -d --build`).

Latest results (2026-11-26):

```
npm run check
  eslint: 0 problems; prettier: all files formatted; tsc: 0 errors
  vitest unit: 6 files, 93 tests passed
  npm audit (production dependencies): found 0 vulnerabilities
vitest integration: 25 tests passed (real PostgreSQL, production build)
playwright: 16 passed, 2 skipped by design (admin and inactivity run on the tablet project only)
lighthouse (mobile, simulated 4G): accessibility 100 on /masuk, /toko, /konsultasi, /privasi, /admin; performance 90 to 96; CLS at most 0.002
docker compose up (local verification): db healthy, migrate ok, app healthy as uid 1000, backup written, app about 60 MB RAM
```

## 3. Acceptance criteria

| Phase | Criterion | Result |
|---|---|---|
| 0 | Questions, scoring, product map, outcome fields captured exactly; plan written | **Pass** (`REFERENCE_EXTRACT.md`) |
| 1 | `docker compose up` brings up app and database | **Pass** (verified locally with a throwaway env file, then removed) |
| 1 | Admin can log in; migrations and seeds run clean and idempotent; tests green | **Pass** |
| 2 | Nothing stored before consent; decline and under-18 store nothing | **Pass** (integration and e2e row counts) |
| 2 | Result matches the prototype for every answer combination | **Pass** (4,096 combinations; recommendations also for 5 photo findings each) |
| 2 | E2E green | **Pass** |
| 3 | Outcomes saved and exported with the agreed columns; roles enforced | **Pass** |
| 3 | Offline submit syncs when back online | **Pass** (e2e: offline consultation and outcome, then sync) |
| 4 | Overlays align on test faces in three angles | **Pass on the canonical face model** (renders in `docs/images/regions-*.png`, tests for placement, side-view visibility, yaw and roll). **Real faces not yet verified** (no real face may be used in this project; owner check in OPEN_ITEMS O21) |
| 4 | Works offline after first load | **Partial**: a loaded consultation finishes offline (e2e). Reloading the page while offline relies on the service worker cache, which is implemented but not covered by an automated test |
| 4 | No photo leaves the browser except to the mock endpoint | **Pass** (mock provider; image held in memory; never stored) |
| 5 | All behaviour proven with the mock including failure modes | **Pass** (unit, integration, e2e) |
| 5 | Gemini provider compiles and has contract tests; no real call made | **Pass**. No Gemini call was made at any time |
| 6 | Security checklist complete | **Pass** (`PRIVACY.md` section 6, 22 controls) |
| 6 | Lighthouse accessibility at least 90 on key screens | **Pass** (100) |
| 6 | E2E green | **Pass** |
| 7 | Eval scripts and README; DEPLOY.md; EVALUATION.md; DA runbook | **Pass**. Deployability by a newcomer is supported by the step-by-step DEPLOY.md and the local Compose run; not tested by a second person |
| 7 | Owner has everything to run the pilot once Legal approves | **Pass, gated** by Legal approval of the consent text (O04) and the open items below |

## 4. Decisions made (highlights; full list in DECISIONS.md)

- **D017** Default model `gemini-3.5-flash-lite`, not the brief's `gemini-2.5-flash`, which shuts down on 2026-12-01 and is limited to existing users. Comparison model `gemini-3.8-flash`.
- **D020** No `temperature` for Gemini 3 and later (deprecated sampling parameter there); stability is measured in evaluation instead.
- **D023** Paid tier enforced in code: `AI_PROVIDER=gemini` refuses to start without `GEMINI_PAID_TIER_CONFIRMED=true`.
- **D027 to D030** The prototype's photo override (one priority product when the photo shows flakes or redness) is reproduced exactly and mapped from the new observations; applies only when the photo is used.
- **D005** PostgreSQL 18 (same as Tractivity on the shared server) instead of 16.
- **D051 to D054** Hand-written service worker; one global stylesheet; strict script CSP with inline styles allowed; Zod kept out of client bundles (it triggered a CSP violation).
- **D055 to D057** Client-generated UUIDv7, the consultation row created after the age step, and a full offline questionnaire-only path that the server recomputes on sync.
- **D058 to D060** Region polygons derived from the canonical model; side views draw only the near cheek and under-eye; shared callout numbers across angles.
- **D061, D062** E2E stubs MediaPipe only in a dedicated test build; integration tests are black-box HTTP against the production build.

## 5. Bugs found and fixed during verification

1. Camera stream lost after the first photo review (the video element was unmounted), so the shutter never enabled for the second angle. Fixed by keeping the video mounted.
2. Wide tables pushed the result page 116 px past a 360 px screen. Fixed with `min-width: 0` on grid items and focusable scroll regions for tables.
3. Sticky action bar covered the infographic on phones. Made static on small screens.
4. Offline chip widened the phone top bar and zoomed the page out. Top bar now wraps; e2e guards against horizontal overflow.
5. Zod's JIT probe caused a CSP violation in the browser. Zod removed from client bundles.
6. Colour contrast of the footer (3.95:1) and the logo aspect ratio. Fixed.

## 6. Risks and open questions

| Priority | Item |
|---|---|
| High | **O04** Consent text, privacy notice, and disclaimer need Legal approval; DPIA advisable. Pilot blocked until then (DRAFT banner shown to DAs). |
| High | **O01, O02, O23** Confirm the model choice; set up the paid-tier project; first live call by the owner (the request shape is contract-tested, not live-tested). |
| High | **O21, O22** Verify overlay alignment and tune quality-gate thresholds on real faces and real store lighting. |
| Medium | **O03** Cost: estimated USD 0.002 to 0.005 per photo, so about 0.006 to 0.014 per three-photo consultation; under one cent per photo, possibly above one cent per consultation. Measure in evaluation. |
| Medium | **O07, O08, O09, O10, O11** CMP review: Indonesian product descriptions (neutral placeholders now), question translations, the prototype photo override, profile naming, and the missing sun step (Bariésun not in the prototype map). |
| Medium | **O14, O13** Real store list, DA accounts, reward options; subdomain and front door. |
| Low | **O19, O24, O25** SKU count as an exact number; consent evidence retention; the DA notes field. |

## 7. Next steps for the owner

1. Send `docs/PRIVACY.md` section 7 and the consent text in `src/copy/id.ts` to Legal; send `docs/REFERENCE_EXTRACT.md` section 9 and `docs/OPEN_ITEMS.md` (CMP rows) to the CMP Manager.
2. Deploy to the server with `docs/DEPLOY.md` using `AI_PROVIDER=mock`, create the admin, import stores, create DA accounts, rehearse in one store.
3. When ready, set up the paid Gemini project, enable it (DEPLOY.md section 8), check one live consultation, then run the evaluation (`eval/README.md`).
4. After Legal approval: set `CONSENT_APPROVED=true` and start the pilot in one or two stores.

## 8. Files added or changed (by area)

- Root: `package.json`, `package-lock.json`, `tsconfig.json`, `next.config.ts`, `eslint.config.mjs`, `vitest.config.ts`, `playwright.config.ts`, `drizzle.config.ts`, `.prettierrc.json`, `.prettierignore`, `.gitignore`, `.gitattributes`, `.dockerignore`, `.env.example`, `Dockerfile`, `docker-compose.yml`, `docker-compose.dev.yml`, `CLAUDE.md`, `README.md`.
- `src/domain/` (19 modules), `src/server/` (env, db, auth, http, services, ai, seed), `src/app/` (pages and 29 API route files), `src/components/` (consultation, admin, shell), `src/lib/` (API client, outbox, MediaPipe loader, capture, overlay), `src/copy/id.ts`, `src/proxy.ts`.
- `db/init/01-roles.sh`, `db/migrations/0000 to 0002`, `prompts/skin_observation.v1.md`.
- `public/`: brand assets (extracted from the prototype), optimised hero WebP, 9 illustrations plus manifest, app icon, service worker, MediaPipe model.
- `scripts/`: migrate, seed, create-admin, import-stores, purge, derive-regions, render-regions, gen-illustrations, contact-sheet, optimize-hero, vendor-mediapipe, start-standalone, e2e-server, audit.
- `tests/`: unit (6 test files), integration (API), e2e (Playwright), support, fixtures (canonical face mesh).
- `eval/`: `run.ts`, `metrics.ts`, `README.md`.
- `docker/`: Caddyfile, backup loop, restore.
- `docs/`: all documents listed in README, `images/` (region renders), `screenshots/` (synthetic camera video, no faces).

## 9. Revision 1: event edition (owner review of 2026-11-26)

The owner tested Phases 0 to 7 and asked for an event edition. Decisions D067 to D080.

| # | Owner request | Done |
|---|---|---|
| 1, 2 | No login, no user tracking, no store selection | Users, sessions, and stores tables removed; the analysis opens at `/`; data is stored only as the consultation progresses (consent with the first save). Admin pages behind one `ADMIN_PASSWORD` |
| 3, 4 | Header and footer | Logo plus "AI-Based Skin Barrier Analysis" (set like the logo's "EAU THERMALE" line, D079); one-line footer |
| 5, 6 | Welcome and copy | Duration note and skin tone buttons removed; warm "kamu" copy (D076) |
| 7, 8 | Consent | One screen without scrolling; formal text v0.2-draft; both consents required |
| 9, 10, 11, 13 | Photos | Mandatory, straight after the questions; one full screen, camera only; instant freeze until "Gunakan foto ini"; the result uses the same 3:4 crop as the preview |
| 12 | Result | Profile, "Analisis Wajah" with bold annotations and findings per photo, "Analisis Per Area", "Ringkasan Analisis" with "Langkah Selanjutnya", products and routine, small italic disclaimer |
| 14 | Actions | "Catat Hasil Konsultasi" (Guardian store and DA from fixed lists) and "Kirim Analisis ke Email" (PDF made in the browser, sent through the email provider, never stored) |
| 15 | SKU count | Stepper with quick chips |
| 16, 17 | Premium UI and responsiveness | Display font, View Transitions between screens, pointer spotlight and gradient borders, press ripples for touch, flowing button gradients, aurora background with bubbles, 3D tilt, parallax, scroll reveal (D074, D079); tablet landscape, tablet portrait, and phone layouts |
| 18, 19 | AI and email keys | Real Gemini provider ready (`npm run ai:smoke`), email providers Resend and SMTP ready (`npm run email:test`); the owner adds the keys (DEPLOY.md 8 and 8b) |

Bugs found in the second review and fixed: the camera did not freeze (CSS overrode `hidden`); a long-running dev server started before the refactor answered every write with 500, which the client presented as "offline" (D080: server errors are now reported and retried, only real network failures use the offline path); a race between deferred screen transitions and state sync that could lose a screen change; PDF generation stalled while embedding web fonts per section (now embedded once).

Verification: `npm run check` (format, lint, typecheck, 100 unit tests, dependency audit with 0 vulnerabilities), production build, 23 integration tests, Playwright end to end on tablet landscape, tablet portrait, and phone: 21 passed, 3 skipped by design (tablet-only checks on the phone project).

Open for the owner: O26 to O29 in OPEN_ITEMS.md (Legal review of consent v0.2, erasure without a deletion code, email consent and provider terms).

## 10. Revision 2 (owner feedback, 2026-11-26 evening)

| Owner report or request | Cause and change |
|---|---|
| "Sebentar, ada kendala" and `offline-sync` 500 "reading 'replace'" | The dev server kept a database client built from the schema before the event edition on `globalThis`; every write failed. The client is now rebuilt when the schema module reloads (D083). Verified on the owner's running server without a restart |
| Animations and hover effects not visible | The owner's PC has Windows "Animation effects" off, so the browser asks for reduced motion and the app switched every effect off. Reduced motion is now a gentle mode (D082): no travelling motion, but light, colour, fades, hover and press feedback, the score count, and the illustration loops stay |
| Question illustrations should animate | All six already had loops; they were silenced by the setting above. Covered by a new e2e test with reduced motion |
| Images without baked-in backgrounds | Logo now black on transparent; Dépiderm and Hyséac 3-Regul+ cut out to PNG; the seed keeps image paths in step (D084) |
| Remove the offline mode | Online only (D081): outbox, offline sync endpoint, service worker cache, and client-side result removed; failures stop on a retry screen that repeats the failed step; old workers, caches, and the outbox are cleaned up on the next visit |

## 11. Revision 3 (owner feedback, 2026-11-26 night)

| Owner report or request | Cause and change |
|---|---|
| "Console Error: INFO: Created TensorFlow Lite XNNPACK delegate for CPU." | An info line from MediaPipe's WebAssembly runtime, printed through `console.error`; such info and warning lines are now filtered (D087) |
| Site slow and not smooth | Measured with Chrome traces: continuous animations of non-composited properties and large blur filters caused about 8 repaints per frame. All continuous motion now uses transform and opacity; blur and backdrop blur removed where they repainted; the camera check is lighter (D086). Idle paints 960 to 76 per 2 s; slow frames 13 to 18 percent down to 2 percent in reduced-motion mode. The development server (`npm run dev`) is slower than the production build by design; judge smoothness with `npm run build` then `npm start` |
| Every analysis gives the same result | All analyses ran on the mock provider (the AI usage ledger shows only `mock`). The mock now varies per photo and the result says "Mode simulasi"; real results need `AI_PROVIDER=gemini` with the key (DEPLOY.md section 8) |
| Annotations must justify the findings and cover more of the face | Prompt v2 and schema add a location box per spot or patch; the overlay marks each one (ring for spots, soft area for patches), with a legend and a location count per finding; wider forehead and cheek regions (D085) |

## 12. Revision 4 (owner feedback, 2026-11-26 night)

| Owner request | Result |
|---|---|
| Activate AI analysis | Owner confirmed billing (paid tier). `.env` set to `AI_PROVIDER=gemini`, `GEMINI_PAID_TIER_CONFIRMED=true`, `GEMINI_MEDIA_RESOLUTION=MEDIUM` (values written by script, nothing printed). The first live call exposed a schema the API refuses ("too many states"); fixed (D088). Live result on a synthetic illustrated face: every drawn finding found and boxed precisely; USD 0.003 per photo, about USD 0.009 per consultation |
| Same products and routine every time | Cause: the prototype photo override replaced the routine with Gel-Cream alone whenever the photo showed redness (18 of 24 combinations). Now the photo sets the priority product and the routine stays (D089); every combination gives three products |
| Wider forehead annotation | Temple to temple, down to the brows, and lifted above the mesh edge (D090) |
| Colour per face area | Hatched areas in their own colours with a legend (D090) |
