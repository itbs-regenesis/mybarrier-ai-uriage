# Plan: URIAGE Skin Barrier Check

Status: Phases 0 to 7 complete (see FINAL_REPORT.md). Last update 2026-11-26.
Inputs: master prompt, `REFERENCE_EXTRACT.md` (prototype rules), `DECISIONS.md` (D001 to D050), `OPEN_ITEMS.md` (O01 to O20).

## 1. What we build

A privacy-first web app that a URIAGE Dermo Advisor (DA) runs at a Guardian counter in 3 to 5 minutes: consent, age range, six questions, optional three guided selfies, a profile (A. Stable, B. Stressed, C. Fragile) shown as an infographic with annotated photos and a URIAGE routine, then the DA records the outcome. Management views and exports records. Questionnaire-only mode always works, offline and without a camera.

## 2. Architecture

```
Tablet or phone (PWA, Next.js client)
  consent gate -> questionnaire -> [camera + MediaPipe quality gate -> 1024px JPEG, EXIF stripped]
  IndexedDB outbox (outcomes, finalised consultations)    service worker (app shell, illustrations, MediaPipe)
        |  HTTPS (Cloudflare Tunnel or Caddy)
        v
Next.js server (one container, 127.0.0.1:3100)
  route wrapper: CSRF, session, role, rate limit, Zod, error mapping
  services (transactions + audit) ----> PostgreSQL 18 (own container, own volume)
  SkinVisionProvider: mock | gemini ----> Gemini API (paid tier, image held in memory only)
        ^
  domain/ (pure): scoring, fusion, recommendation, regions, finding mapping, blocklist
```

Key properties:

1. **Deterministic where it matters.** The language model only describes visible regions as validated JSON. Profile, fusion, finding, and recommendations are pure code (`src/domain`), versioned by `scoring_version`.
2. **Photo never blocks.** Hard timeout 25 s, one retry on invalid JSON or transient error, then questionnaire-only with a clear message.
3. **Photos never stored.** Downscaled JPEG in browser memory and in server memory for the duration of one call. Overlays are drawn by canvas from MediaPipe landmarks on the unmodified photo.
4. **Consent is a hard gate.** No consultation row, no answer, no camera permission before consent A; no photo before consent B.
5. **Mock first.** `AI_PROVIDER=mock` is the default; the app starts and every test passes with no key.

### 2.1 Data model (finalised in Phase 1 migrations)

| Table | Purpose | Notes |
|---|---|---|
| `stores` | Store master | Regenesis name, Guardian name, city, active |
| `users` | DA and admin accounts | role `admin|da`, argon2id hash, active, last login |
| `user_stores` | DA store assignment | many to many |
| `sessions` | Cookie sessions | token SHA-256, user, store, expiry |
| `consent_versions` | Versioned consent text | version, language, full text, sha256, `draft|approved`, effective date |
| `consent_records` | Consent evidence | consultation, version, A, B, timestamp, store, DA, UA HMAC, withdrawn_at |
| `consultations` | One customer session | store, DA, age range, status, started/finished, scoring_version, deletion_code_hash, deleted_at |
| `answers` | Q1 to Q6 (+ optional safety) | question key, option index, score or concern |
| `photo_analyses` | Validated observation per angle | angle, observation JSON, provider, model, prompt_version, quality_usable |
| `results` | Authoritative result | questionnaire score and profile, photo signal, final profile, basis, concern, finding, recommended SKUs, scoring_version |
| `products` | Catalogue | key, SKU code, name, category, Indonesian description, image, active, sort |
| `outcomes` | DA outcome | purchase, sku_count, basket_idr, reward, notes, recorded_by, recorded_at, idempotency key |
| `ai_usage` | Cost tracking | provider, model, prompt version, tokens in/out, latency, status, estimated cost, no content |
| `app_settings` | Runtime settings | `AI_ENABLED` kill switch, safe thresholds, reward options |
| `audit_log` | Append-only trail | logins, admin changes, exports, deletions, settings |
| `idempotency_keys` | Replay protection | key, route, response hash, expiry |

### 2.2 Future extension (not built)

QR self-scan (O16): `POST /api/consultations` already accepts a session principal; a later `customer_session_tokens` table (single use, 15-minute expiry, bound to store and DA) can authorise a customer-driven consultation without changing the consultation API. Documented in `ARCHITECTURE.md` in Phase 1.

## 3. Phases and task list

Legend: [x] done, [ ] to do. Each phase ends with `npm run check`, a commit on `develop`, and a report (prompt section 15), then waits for "lanjut".

### Phase 0: Recon and plan (this phase)
- [x] Strip and read the prototype; extract 10 unique images (13 URIs, 3 duplicates) to `public/assets/`
- [x] `REFERENCE_EXTRACT.md`: questions, scores, thresholds, product map, mapping, photo override, outcome fields, tokens, expected-output layout
- [x] Read Tractivity conventions (Docker, Caddy or Cloudflare Tunnel, PostgreSQL 18, roles, argon2, Drizzle, audit)
- [x] Read the current Gemini docs (models, deprecations, pricing, media resolution, structured output, terms, SDK)
- [x] `DECISIONS.md`, `OPEN_ITEMS.md`, `ASSETS.md`, this plan
- [x] Git repository with `main` and `develop`

### Phase 1: Foundation
- [x] Scaffold Next.js 16 + TypeScript 6 strict, ESLint, Prettier, Vitest, Playwright; `npm run check` (lint, typecheck, unit, `npm audit --omit=dev`)
- [x] `CLAUDE.md`, `README.md`, `.env.example` (empty placeholders), `.gitignore` (eval photos, env files)
- [x] Design tokens ported to `src/styles/tokens.css`; hero image optimised (D049)
- [x] Drizzle schema for all tables in 2.1, migrations, two DB roles, seed (stores fixture, products, consent draft), `scripts/create-admin.ts`, `scripts/import-stores.ts`
- [x] Auth: login, logout, `/api/me`, sessions, CSRF, login rate limit, roles; store selection per device
- [x] `/api/health`, pino logger with redaction, typed errors with Indonesian messages
- [x] `Dockerfile`, `docker-compose.yml`; verify `docker compose up` locally
- Accept: compose up works, admin logs in, migrations and seeds run clean, tests green

### Phase 2: Consent, questionnaire, result without photo
- [x] `src/copy/id.ts` (all strings, consent draft v0.1, disclaimer)
- [x] Welcome, consent (A, B, decline), age gate (under 18 ends, nothing stored), six questions with auto-advance
- [x] Six question SVGs plus three profile visuals, three skin tones, manifest
- [x] `scoreQuestionnaire`, `recommend` (prototype port incl. override), routine builder; property test against a verbatim port of the prototype's `calculateResult` and `renderReco` over all 4^6 = 4,096 answer combinations times 4 photo findings
- [x] API: create consultation with consent, answers, result; deletion code
- [x] Result infographic (questionnaire-only variant), inactivity wipe, safety question behind flag
- [x] E2E: happy path, decline path, under-18 path (database row counts unchanged)

### Phase 3: Outcomes and admin
- [x] Outcome form, idempotent endpoint, IndexedDB outbox with retry and sync on reconnect
- [x] Admin: summary, filtered table, CSV export, users, stores, products (active, description), consultation deletion, audit log view
- [x] Tests: role matrix, idempotency, CSV format, offline sync e2e

### Phase 4: Photo capture and quality gate (mock AI)
- [x] Self-hosted MediaPipe (WASM + model, license recorded), camera flow with guide oval and hints, yaw and roll, brightness, sharpness, colour cast, single face
- [x] Upload fallback with the same checks; downscale to 1024 px, JPEG 0.85
- [x] `src/domain/regions.ts` polygons (8 regions, visibility per angle), canvas overlay with callouts, overlay toggle
- [x] Photo sections of the infographic, PNG download, print stylesheet
- [x] Screenshot verification on synthetic faces in three angles

### Phase 5: AI provider and fusion
- [x] Provider interface, `MockProvider` (all severities and failure modes), `GeminiProvider` (structured output, media resolution, thinking level), prompt `skin_observation.v1.md`
- [x] Post-validation and diagnostic blocklist, fusion (raise at most one level, never lower), finding mapping (D029)
- [x] `ai_usage`, daily cap, monthly budget soft stop, kill switch, admin "Penggunaan AI" page
- [x] Contract tests with fabricated responses; no live call

### Phase 6: Hardening
- [x] CSP with nonce, HSTS, Permissions-Policy (camera self only), rate limits, upload limits, magic bytes
- [x] `scripts/purge.ts`, deletion flow, `/privasi`, PWA caching, error boundaries
- [x] Accessibility pass (axe, Lighthouse at least 90), performance budget, copy review

### Phase 7: Evaluation harness and handoff
- [x] `eval/` scripts (refuse without `AI_PROVIDER=gemini` and `--confirm-paid`, print the call count first), report metrics
- [x] `DEPLOY.md` (exact commands, reverse proxy, subdomain placeholder, backup, restore, rollback), `EVALUATION.md`, one-page DA runbook (Indonesian), final report

## 4. Risks

| # | Risk | Impact | Mitigation |
|---|---|---|---|
| R1 | Model landscape moves fast (2.5 Flash shuts down 2026-12-01; 3.8 Flash doubles in price 2027-01-01). | Broken calls or cost surprise | Model ID and prices in configuration; provider interface; contract tests; `ai_usage` cost tracking with a monthly budget stop. |
| R2 | The model over-reads redness or flaking (lighting, makeup, skin tone). | Misleading result | Quality gate before upload; `unclear` encouraged; confidence threshold; photo can only raise one level; evaluation across skin tones; overlay copy says "indikasi". |
| R3 | Overlays look precise but are misplaced, especially on side views. | Anti-goal 1.4 | Region polygons from MediaPipe indices; side views draw only reliable regions; screenshot review on several faces; overlay toggle. |
| R4 | Consent text not approved by Legal in time. | Pilot delay | Draft banner and startup warning; `CONSENT_APPROVED` gate documented in `DEPLOY.md`. |
| R5 | MediaPipe performance on low-end tablets. | Slow capture | GPU delegate with CPU fallback, detect at reduced frame rate, upload fallback. |
| R6 | Offline store network. | Lost outcomes | IndexedDB outbox with idempotency keys; questionnaire-only works offline after first load. |
| R7 | PNG export under strict CSP (DOM-to-image uses inline styles and data URLs). | Export fails | Verify early in Phase 4; plan B is a self-written canvas renderer. |
| R8 | Shared server resources. | Impact on Tractivity | Memory and CPU limits in compose, separate DB container, no GPU work on the server. |
| R9 | Brand and medical wording. | Regulatory exposure | Single copy file, disclaimer on every result, blocklist on AI text, no product claims beyond approved copy. |

## 5. Quality bar

- Tests: unit (domain, schemas, blocklist, CSV), API (consent gate, roles, rate limit, idempotency, deletion cascade), e2e (Playwright, phone and tablet viewports), accessibility (axe).
- UI: 48 px touch targets, no horizontal scroll at 360 px, two-column result in landscape tablet, WCAG AA contrast, Indonesian screen reader labels, `prefers-reduced-motion` respected.
- Performance targets (measured in Phase 6): first load on a mid-range tablet over 4G under 3 s; interaction feedback under 100 ms; result under 1 s questionnaire-only.
