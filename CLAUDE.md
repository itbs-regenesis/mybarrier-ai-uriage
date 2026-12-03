# CLAUDE.md: URIAGE Skin Barrier Check

Read this first; it survives context resets. The owner's full brief is `docs/SPEC.md` (verbatim). Business rules come from the HTML prototype and are captured in `docs/REFERENCE_EXTRACT.md`; where the brief and the prototype disagree on scores, thresholds, or product mapping, the prototype wins. Decisions are in `docs/DECISIONS.md` (D001 onward), open items in `docs/OPEN_ITEMS.md`, the task list in `docs/PLAN.md`.

## 1. Product

Event edition (Revision 1, DECISIONS D067 onward): a public landing-style web app at `/` with no login and no store selection. Consent (A and B both required), age range, six questions, three mandatory guided photos (front, left, right), a profile (A. Stable, B. Stressed, C. Fragile) shown as an infographic with annotated photos, summary, and a URIAGE routine; then the outcome page: optional customer name, phone, and email (stored as a lead, with consent), the emailed PDF of the result, and the DA's record with the Guardian store and DA name chosen from fixed lists (`src/domain/event.ts`). Admin (`/admin`, one `ADMIN_PASSWORD`) views and exports records and leads. Educational and visual only: never a diagnosis.

## 2. Non-negotiable rules (from the brief)

1. Never read, print, log, or commit `.env`, `.env.*` (except `.env.example`), `secrets/*`, or key files. Never ask for a key in chat.
2. No paid or metered API call (Gemini) unless the owner says so explicitly. Development and tests use `AI_PROVIDER=mock`.
3. No access to production or remote servers. Prepare files and `docs/DEPLOY.md`; the owner runs server commands.
4. The originals in the parent folder (HTML prototype, expected-output PNG) are read-only.
5. No real face photos in the repository, including fixtures. Tests use the canonical face mesh (`tests/fixtures/canonical_face_model.obj`) and synthetic video. `eval/` data is gitignored.
6. No generative editing of faces. Overlays are drawn by code on the unmodified photo.
7. No em dash or en dash as punctuation in docs, comments, or UI copy.
8. Docs, code, comments, commits: formal English. Customer UI: warm Indonesian ("kamu"); consent and privacy text formal ("Anda"); English skincare terms. All UI strings live in `src/copy/id.ts`.
9. Never claim the system detects "skin barrier damage"; use "indikasi" and "observasi visual". Every result shows the disclaimer.
10. Decide sensible defaults yourself and record them in `docs/DECISIONS.md`; ask only when blocked.
11. Customer name, phone, and email are stored only in the `leads` table, optional and only with the customer's consent (owner decision 2026-12-03, D115; it replaces the earlier rule that they are never stored). Never log them, never put them in the audit log, never ask for an address or any further identity field without a new decision.

## 3. Architecture

- One Next.js 16 app (App Router, `output: 'standalone'`, `src/proxy.ts` sets a per-request CSP nonce), PostgreSQL 18 via Drizzle and postgres.js, Zod 4, pino, pdf-lib and html-to-image (client PDF), nodemailer and the Resend HTTP API (email).
- `src/domain/`: pure logic, no I/O, unit tested: questionnaire, scoring (`config.ts` holds the versioned thresholds), photo signal, fusion, recommendation (exact prototype port including the photo override), routine, findings, regions (MediaPipe indices), quality gate, blocklist, CSV, summary builder, event lists, API schemas. `taxonomy.ts` holds the keys without Zod (client bundles must not load Zod: it probes `new Function`, which the CSP blocks).
- `src/server/`: env, db (schema, client), auth (admin password and HMAC cookie), http (`route()` wrapper: rate limit, CSRF, admin check, Zod, error mapping), services (transactions plus audit), ai (provider interface, mock, gemini, pipeline), email (mock, resend, smtp providers).
- `src/app/api/**`: thin route handlers, no business logic. Pages: `/` (consultation), `/privasi`, `/admin/*`; `/konsultasi` redirects to `/`.
- `src/components/consult/`: the consultation state machine (`ConsultationApp.tsx`), screens, guided capture (3:4 crop identical to the preview, instant freeze), result infographic, outcome form with the optional customer fields and the email button. `src/lib/`: API client, MediaPipe loader, image capture, overlay renderer, PDF builder, UI effects.
- Photos never touch disk, logs, or the database: browser memory, then server memory for one AI call. Only the validated observation is stored.
- The final profile is computed by code (`computeResult`), never by the model. The photo can raise the profile by at most one level and never lowers it.

## 4. Commands

| Command | What it does |
|---|---|
| `npm run db:dev:up` / `db:dev:down` | Dev PostgreSQL in Docker on 127.0.0.1:5433 (databases `skinbarrier`, `skinbarrier_test`, `skinbarrier_e2e`) |
| `npm run dev` | Next dev server on port 3100 (needs env vars, see README) |
| `npm run check` | Lint, typecheck, unit tests, dependency audit (the quality gate) |
| `npm run build` then `npm run test:integration` | API tests against the production build and the test database |
| `npm run test:e2e` | Playwright on tablet and phone viewports, the responsive audit on seven sizes (`responsive.spec.ts`), the PDF check on Chromium and WebKit (`pdf.spec.ts`), and the iPad result check in WebKit with an element-level fake camera (`ipad.spec.ts`); builds `.next-e2e` with the MediaPipe stub hook. WebKit needs `npx playwright install webkit` once |
| `npm run db:generate` | New migration from schema changes (`-- --custom` for hand-written SQL) |
| `npm run db:migrate` / `db:seed` | Apply migrations as the migrator role / seed products, consent draft, settings |
| `npm run db:reset -- --yes` | Drop and recreate the local schema (local databases only) |
| `npm run ai:smoke -- --image x.jpg --confirm-paid` | One real Gemini call (paid; only when the owner says so) |
| `npm run email:test -- --to address` | One test email through the configured provider |
| `npm run purge [-- --apply]` | Retention purge, dry run by default |
| `npm run eval -- --models a,b --confirm-paid` | Real-model evaluation (refuses without paid flags) |
| `npm run regions:derive` | Re-derive region polygons from the canonical face model |

On this Windows machine: stop any server running from `.next/standalone` before `next build` (Windows locks the files). If another project holds port 5433, start the dev database with `DEV_DB_PORT=5434` and run the tests with `TEST_DB_HOST=127.0.0.1:5434`. Git Bash rewrites leading `/` in arguments; use `MSYS_NO_PATHCONV=1` with `docker compose exec`.

## 5. Never do

- Store or log a photo or the emailed PDF; log or audit a customer name, phone, or email; add a public share URL; or add a customer identity field beyond name, phone, and email (D115).
- Give clickable controls a hover transform (translate): it makes them jitter under a resting pointer (D075).
- Add offline storage, a service worker cache, or a client-side result: the app is online only (D081).
- Switch everything off under reduced motion: that mode keeps light, colour, fades, and small loops (D082).
- Let the model decide the profile or the products, or show model text without the blocklist.
- Change a scoring threshold without bumping `SCORING_CONFIG.version`; change consent text without bumping `consent.version`.
- Add inline scripts or third-party origins (the CSP allows self only).
