# CLAUDE.md: URIAGE Skin Barrier Check

Read this first; it survives context resets. The owner's full brief is `docs/SPEC.md` (verbatim). Business rules come from the HTML prototype and are captured in `docs/REFERENCE_EXTRACT.md`; where the brief and the prototype disagree on scores, thresholds, or product mapping, the prototype wins. Decisions are in `docs/DECISIONS.md` (D001 onward), open items in `docs/OPEN_ITEMS.md`, the task list in `docs/PLAN.md`.

## 1. Product

Web app for URIAGE Dermo Advisors (DA) at Guardian counters: consent, age range, six questions, optional three guided selfies, a profile (A. Stable, B. Stressed, C. Fragile) shown as an infographic with annotated photos and a URIAGE routine, then the DA records the outcome. Admin views and exports records. Educational and visual only: never a diagnosis.

## 2. Non-negotiable rules (from the brief)

1. Never read, print, log, or commit `.env`, `.env.*` (except `.env.example`), `secrets/*`, or key files. Never ask for a key in chat.
2. No paid or metered API call (Gemini) unless the owner says so explicitly. Development and tests use `AI_PROVIDER=mock`.
3. No access to production or remote servers. Prepare files and `docs/DEPLOY.md`; the owner runs server commands.
4. The originals in the parent folder (HTML prototype, expected-output PNG) are read-only.
5. No real face photos in the repository, including fixtures. Tests use the canonical face mesh (`tests/fixtures/canonical_face_model.obj`) and synthetic video. `eval/` data is gitignored.
6. No generative editing of faces. Overlays are drawn by code on the unmodified photo.
7. No em dash or en dash as punctuation in docs, comments, or UI copy.
8. Docs, code, comments, commits: formal English. Customer UI: formal Indonesian ("Anda") with English skincare terms. All UI strings live in `src/copy/id.ts`.
9. Never claim the system detects "skin barrier damage"; use "indikasi" and "observasi visual". Every result shows the disclaimer.
10. Decide sensible defaults yourself and record them in `docs/DECISIONS.md`; ask only when blocked.
11. Never collect name, phone, email, or address.

## 3. Architecture

- One Next.js 16 app (App Router, `output: 'standalone'`, `src/proxy.ts` sets a per-request CSP nonce), PostgreSQL 18 via Drizzle and postgres.js, Zod 4, argon2id, pino.
- `src/domain/`: pure logic, no I/O, unit tested: questionnaire, scoring (`config.ts` holds the versioned thresholds), photo signal, fusion, recommendation (exact prototype port including the photo override), routine, findings, regions (MediaPipe indices), quality gate, blocklist, CSV, deletion code, API schemas. `taxonomy.ts` holds the keys without Zod (client bundles must not load Zod: it probes `new Function`, which the CSP blocks).
- `src/server/`: env, db (schema, client), auth (sessions, passwords), http (`route()` wrapper: rate limit, CSRF, session, roles, store, Zod, error mapping), services (transactions plus audit), ai (provider interface, mock, gemini, pipeline).
- `src/app/api/**`: thin route handlers, no business logic. `src/app/{masuk,toko,konsultasi,privasi,admin}` pages.
- `src/components/consult/`: the consultation state machine (`ConsultationApp.tsx`), screens, guided capture, result infographic, outcome form. `src/lib/`: API client, IndexedDB outbox, MediaPipe loader, image capture, overlay renderer.
- Photos never touch disk, logs, or the database: browser memory, then server memory for one AI call. Only the validated observation is stored.
- The final profile is computed by code (`computeResult`), never by the model. The photo can raise the profile by at most one level and never lowers it.

## 4. Commands

| Command | What it does |
|---|---|
| `npm run db:dev:up` / `db:dev:down` | Dev PostgreSQL in Docker on 127.0.0.1:5433 (databases `skinbarrier`, `skinbarrier_test`, `skinbarrier_e2e`) |
| `npm run dev` | Next dev server on port 3100 (needs env vars, see README) |
| `npm run check` | Lint, typecheck, unit tests, dependency audit (the quality gate) |
| `npm run build` then `npm run test:integration` | API tests against the production build and the test database |
| `npm run test:e2e` | Playwright on tablet and phone viewports (builds `.next-e2e` with the MediaPipe stub hook) |
| `npm run db:generate` | New migration from schema changes (`-- --custom` for hand-written SQL) |
| `npm run db:migrate` / `db:seed [-- --fixtures]` | Apply migrations as the migrator role / seed products, consent draft, settings |
| `npm run admin:create -- --username admin` | First admin (password from `ADMIN_PASSWORD` or typed hidden) |
| `npm run stores:import -- --file stores.csv [--apply]` | Store master import, dry run by default |
| `npm run purge [-- --apply]` | Retention purge, dry run by default |
| `npm run eval -- --models a,b --confirm-paid` | Real-model evaluation (refuses without paid flags) |
| `npm run regions:derive` | Re-derive region polygons from the canonical face model |

On this Windows machine: stop any server running from `.next/standalone` before `next build` (Windows locks the files). Git Bash rewrites leading `/` in arguments; use `MSYS_NO_PATHCONV=1` with `docker compose exec`.

## 5. Never do

- Store or log a photo, add a public share URL, or add any field for customer identity.
- Let the model decide the profile or the products, or show model text without the blocklist.
- Change a scoring threshold without bumping `SCORING_CONFIG.version`; change consent text without bumping `consent.version`.
- Add inline scripts or third-party origins (the CSP allows self only).
