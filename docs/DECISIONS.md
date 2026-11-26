# Decisions

One line per decision with its reason. Newest phase at the bottom. "Prompt" means the owner's master prompt (`../CLAUDE_CODE_PROMPT_Skin_Analyzer.md`); "prototype" means the HTML prototype; "Tractivity" means the sibling repository `C:\01_Workspace\Projects\App for Uriage Guardian` (read-only reference for conventions).

Status values: **Final** (decided), **Verify** (decided, to be re-checked in the named phase), **Owner** (decided as a default, owner confirmation requested in `OPEN_ITEMS.md`).

## Phase 0 (2026-11-26)

### Stack

| ID | Decision | Reason | Status |
|---|---|---|---|
| D001 | Next.js 16.4 (App Router, `output: 'standalone'`), React 19, one deployable service. | Prompt default; same major version Tractivity runs on the shared server, so one set of operational knowledge. | Final |
| D002 | TypeScript 6.0.x in strict mode, not TypeScript 7. | TypeScript 7 (native compiler) is current on npm, but Tractivity deliberately stays on 6.0 and Next.js tooling support for 7 must be proven first. Revisit after pilot. | Final (verified: builds and typechecks with Next 16.4) |
| D003 | npm as package manager, `npm run check` as the quality gate. | The prompt names `npm run check`; Tractivity's pnpm shim issues on this Windows machine are avoided. | Final |
| D004 | Drizzle ORM 0.45 with drizzle-kit SQL migrations, postgres.js driver pinned to 3.4.x. | Same as Tractivity (shared conventions, typed schema, plain SQL migrations a reviewer can read, small runtime). postgres.js 4.x is out but its compatibility with drizzle-orm 0.45 is unproven. | Final (verified: postgres.js 3.4.9 with drizzle-orm 0.45.4) |
| D005 | PostgreSQL 18 instead of the prompt's 16. | The shared server already runs `postgres:18` for Tractivity: one image, one set of backup and restore scripts. The app uses no version-specific feature, so 16 remains possible by changing one image tag. | Owner |
| D006 | ESLint (flat config, `eslint-config-next`) plus Prettier, as the prompt states. | Prompt is explicit; Tractivity uses Biome, but lint tooling does not affect deployment conventions. | Final |
| D007 | Plain CSS (global design tokens ported verbatim from the prototype plus CSS Modules per component), no Tailwind. | Keeps the prototype look identical with zero translation of the design tokens and no extra build dependency. | Final |
| D008 | Zod 4 schemas in `src/domain/schemas` shared by client and server; JSON Schema for Gemini produced with `z.toJSONSchema`. | One source of truth for validation and for the model's structured output. | Final |
| D009 | Passwords: argon2id via `@node-rs/argon2`. Sessions: random token in an httpOnly, Secure, SameSite=Lax cookie, only its SHA-256 stored in the database. CSRF: Origin must equal `APP_URL` and writes need a custom `X-Requested-With` header. | Same proven pattern as Tractivity; no third-party auth service. | Final |
| D010 | PWA with Serwist (`@serwist/turbopack` or `@serwist/next`, chosen in Phase 6 after a build test); offline outbox in IndexedDB keyed by an `Idempotency-Key`. | Same library as Tractivity; supports precaching the MediaPipe WASM and model. | Superseded by D051 |
| D011 | Structured JSON logs with pino; a redaction list for `authorization`, `cookie`, `image`, `password`, `deletionCode`. | Prompt observability rule; prevents personal data in logs by construction. | Final |
| D012 | Rate limiting in process memory (single app container), keyed by an HMAC of the client address with a daily rotating salt. | The app runs as one container on a shared server; no Redis needed. Documented limit: limits reset on restart. | Final |
| D013 | Client address read only from the header written by the configured proxy (`TRUSTED_PROXY=cloudflare|caddy|none`). | Tractivity convention; prevents spoofed `X-Forwarded-For`. | Final |
| D014 | Docker: multi-stage `Dockerfile` (`runner` and `tools` targets, non-root `node` user), `docker-compose.yml` with `db`, one-shot `migrate`, `app`, `backup`, optional `caddy` or `cloudflared` profile. Compose project name `skinbarrier`, app bound to `127.0.0.1:${APP_PORT:-3100}`. | Mirrors Tractivity; port 3100 avoids Tractivity's 3000 on the same host; separate database container and volume, so the two systems never share data. | Final |
| D015 | Two database roles: `skinbarrier_migrator` (DDL) and `skinbarrier_app` (DML only, no UPDATE or DELETE on `audit_log` and `consent_records` except the withdrawal flag). | Tractivity convention; makes the audit trail append-only at the privilege level. | Final |
| D016 | Repository in `skin-barrier-app/`, branches `main` and `develop`, work committed on `develop`. | Prompt. The originals stay in the parent folder and are never modified. | Final |

### AI provider (findings from the official Gemini API documentation, read 2026-11-26)

Sources: Gemini models, deprecations, pricing, media resolution, structured output, libraries, and additional terms pages under `ai.google.dev/gemini-api/docs/...` (they now redirect to `aistudio.google.com/docs/...`).

| ID | Decision | Reason | Status |
|---|---|---|---|
| D017 | Default `GEMINI_MODEL=gemini-3.5-flash-lite`; the evaluation compares it with `gemini-3.8-flash` (and any other configured ID). The prompt's default `gemini-2.5-flash` is not used. | Docs: `gemini-2.5-flash` is deprecated, limited to existing users, and shuts down on 2026-12-01 (requests are then routed to `gemini-3.5-flash-lite`). `gemini-2.5-flash-lite` is limited to users who used 2.5 before. `gemini-3.5-flash-lite` is Stable, has no announced shutdown, and is named for new projects. The model ID lives only in configuration. | Owner |
| D018 | Prices are configuration only: `AI_PRICE_INPUT_PER_MTOK_USD` and `AI_PRICE_OUTPUT_PER_MTOK_USD` (per model map allowed). `.env.example` documents the 2026-11-26 list prices as comments: 3.5 Flash-Lite input 0.30, output 2.50; 3.8 Flash input 0.75, output 3.75 until 2026-12-31, then 1.50 and 7.50 (USD per million tokens, output includes thinking tokens). | Prompt: never hard-code prices. 3.8 Flash doubles in price on 2027-01-01, which is exactly the kind of change configuration must absorb. | Final |
| D019 | Official SDK `@google/genai` (current 3.6.x), `models.generateContent` with `responseMimeType: 'application/json'` and `responseJsonSchema`. | Docs: this is the documented structured output path in JavaScript. The newer Interactions API exists, but `generateContent` is still documented and has no announced shutdown. The provider interface isolates this choice. | Verify (contract tests done against SDK 3.6.1 types; first live call by the owner) |
| D020 | No `temperature` parameter for Gemini 3 and later models; determinism comes from the strict schema, a low thinking level, post-validation, and measured run-to-run stability in evaluation. `GEMINI_TEMPERATURE` is optional and sent only when set (for older models that accept it). | Conflict with the prompt ("temperature 0"): the Gemini 3.8 migration guide lists `temperature`, `top_p`, and `top_k` as deprecated sampling parameters for Gemini 3 and later. | Verify (first live call by the owner) |
| D021 | Global `mediaResolution: MEDIA_RESOLUTION_LOW` by default (`GEMINI_MEDIA_RESOLUTION`, may be raised to `MEDIUM`). | Docs: on Gemini 3 and 4 an image costs 280 tokens at LOW, 560 at MEDIUM, 1120 at HIGH and by default. Global setting works on all multimodal models; per-part setting is experimental. Evaluation decides whether LOW still sees flaking texture. | Verify (Phase 7 eval) |
| D022 | Thinking level from `GEMINI_THINKING_LEVEL` (default `low`); never `minimal` on 3.8 Flash. | Docs: Gemini 3.8 Flash accepts `low`, `medium` (default), `high`, and rejects `minimal`; thinking tokens are billed as output. Flash-Lite's supported levels are to be confirmed. | Verify (first live call by the owner) |
| D023 | Paid tier only. The app refuses `AI_PROVIDER=gemini` at startup unless `GEMINI_PAID_TIER_CONFIRMED=true`. | Terms: Unpaid Services content is used to improve Google products and may be read by human reviewers, and personal data must not be sent there. Paid Services content is not used to improve products and is logged for a limited period only for abuse detection. | Final |
| D024 | Consent B states that the photo is sent to Google and may be processed or cached outside Indonesia. | Terms: paid data "may be stored transiently or cached in any country in which Google or its agents maintain facilities". | Final |
| D025 | One AI call per angle (front, left, right), as in the prompt's endpoint. A configuration switch `AI_ANGLES_PER_CALL=1|3` is designed in, so evaluation can test one call with three images. | Cost estimate below is under one US cent per photo but can exceed one cent per three-angle consultation; one call for three images removes two copies of the prompt text and of the thinking overhead. | Verify (Phase 7 eval) |

Cost estimate for `gemini-3.5-flash-lite` per angle (to be measured in evaluation): input about 280 image tokens plus about 1,500 to 2,000 prompt tokens, so about 0.0006 USD; output about 400 to 600 JSON tokens plus 0 to 1,000 thinking tokens, so about 0.001 to 0.004 USD. Total about 0.002 to 0.005 USD per angle, about 0.006 to 0.014 USD per three-angle consultation. On `gemini-3.8-flash` at the 2027 price the same call is about 0.004 to 0.012 USD per angle.

### Business rules (prototype versus prompt)

| ID | Decision | Reason | Status |
|---|---|---|---|
| D026 | Scores, thresholds (0 to 4, 5 to 9, 10 to 15), and the concern keys are ported unchanged from the prototype. | They match the prompt; no conflict. | Final |
| D027 | `recommend()` takes `(profile, concern, context)` where `context` holds the Q2, Q3 scores and the photo finding, because the prototype's mapping depends on them (photo override in `renderReco()`). | Conflict: the prompt specifies `recommend(profile, concern)`; the prototype's business rule also uses answers and photo finding. Prototype wins. | Final |
| D028 | The prototype's photo override (list replaced by one product: Xémose C8+ Balm for dry plus flakes, otherwise Cica Daily Gel-Cream) is reproduced exactly. The structured routine is built around the recommended list, so an override result shows a one-product routine plus the follow-up step. | Prototype wins on mapping. Flagged to CMP because a one-product routine is a business choice. | Owner |
| D029 | The prototype's single photo finding (`flakes`, `redness`, `none`, `unclear`) is derived in code from the validated observations: front-view quality usable and overall confidence at or above `PHOTO_MIN_CONFIDENCE` (0.6); among `flaking` and `redness` observations with confidence at or above the threshold, take the one with the highest severity, required severity at least `PHOTO_FINDING_MIN_SEVERITY` (default 2, "Sedang"); ties go to `redness` then `flaking` by summed severity; nothing qualifying gives `none`; unusable or low confidence gives `unclear`. | The new pipeline returns per-region observations, not one label; this mapping is the most conservative equivalent and is unit tested and configurable. | Owner |
| D030 | The photo override applies only when the photo was actually used (basis `questionnaire_and_photo`). | Keeps the rule "photo never affects anything when quality or confidence is insufficient". | Final |
| D031 | Profile badge shows the prompt's labels (A. Stable, B. Stressed, C. Fragile) with the prototype's Indonesian headline as the sub-heading (for example "B. Stressed: Sesekali terasa tidak nyaman"). | Combines the prompt's taxonomy with the prototype's customer wording. | Owner |
| D032 | Questionnaire auto-advances after a short delay (default 450 ms, none under reduced motion), with a "Sebelumnya" button. The prototype used an explicit Next button. | Prompt UX rule; not a business rule. | Final |
| D033 | Customer-facing copy uses "Anda" (formal), while the prototype uses "kamu". | Prompt requires formal Indonesian. | Final |
| D034 | Outcome: `purchase` stored as boolean; `reward` stored as a code (`NONE`, `SAMPLE`, `GWP`, `PWP`) from settings, labels from the prototype; `basket_idr` integer rupiah, 0 to 100,000,000. | Prototype values, typed for reporting. | Final |
| D035 | `sku_count` stored as an integer 0 to 50; the form offers quick chips 0, 1, 2, 3, 4 and a stepper beyond. The prototype's "4+" bucket is replaced by the exact number. | More accurate reporting; the CSV can still be bucketed. | Owner |
| D036 | Store and DA in the outcome come from the session (store chosen at login, DA = signed-in user), not free text. | Prompt; removes typing errors and personal free text. | Final |
| D037 | CSV export: UTF-8 with BOM, the prompt's 14 columns, CRLF line endings, values that start with `=`, `+`, `-`, `@`, tab, or carriage return prefixed with an apostrophe. | Excel compatibility (prompt) and formula injection protection (Tractivity convention). | Final |
| D038 | Questions are translated into formal Indonesian with English skincare terms; each translation is listed side by side with the original in `REFERENCE_EXTRACT.md` (Phase 2) for CMP review. | Prompt 5.1; clinical meaning must not drift. | Owner |
| D039 | No sun protection step in routines. | The prototype map has no URIAGE sun product (Bariésun exists in the Guardian range but not in the map). Added to `OPEN_ITEMS.md`. | Owner |

### Privacy and data

| ID | Decision | Reason | Status |
|---|---|---|---|
| D040 | Consultation IDs are UUIDv7 generated by the server; the row is created only by `POST /api/consultations` with consent A true. | Hard consent gate (prompt 10.1). Time-ordered UUIDs index well. | Final |
| D041 | Deletion code: 8 characters from the Crockford base32 alphabet without I, L, O, U; stored as HMAC-SHA256 keyed by `APP_SECRET`, so admin can look it up without storing it in clear. | Prompt 10.5 ("stored as a hash") while keeping lookup possible. | Final |
| D042 | User agent stored as HMAC-SHA256 only; no raw IP anywhere; rate-limit keys live in memory only. | Prompt 10.2 and data minimisation. | Final |
| D043 | Retention default `RETENTION_MONTHS=24`; `scripts/purge.ts` dry run by default, `--apply` to delete; aggregates kept per store, month, profile, concern, basis only if `PURGE_KEEP_AGGREGATES=true`. | Prompt 10.4. | Final |
| D044 | Dates are stored as `timestamptz` (UTC) and shown in Asia/Jakarta. | Tractivity convention; store reports by local day. | Final |
| D045 | Inactivity timeout `INACTIVITY_TIMEOUT_SECONDS=90` on consent and result screens; a wipe clears in-memory state, revokes object URLs, clears canvases, and stops camera tracks. | Prompt section 4. | Final |

### Visual and photo pipeline

| ID | Decision | Reason | Status |
|---|---|---|---|
| D046 | Face landmarks: `@mediapipe/tasks-vision` 1.2.x (Apache-2.0), WASM and `face_landmarker.task` (float16) self-hosted under `public/vendor/mediapipe/`; source URL, version, and license recorded in `ASSETS.md` when downloaded. | Prompt; offline store tablets. | Final (verified: Apache-2.0, model hash pinned, see ASSETS.md; real detector runs under the CSP) |
| D047 | Infographic PNG: client-side DOM-to-canvas with `html-to-image` (MIT), photos composed from in-memory blobs; overlays are canvas layers on the unmodified photo. Print stylesheet as the fallback. | Prompt 8.5: no server round trip and no upload. The library must work under the strict CSP; verified in Phase 4 with a self-written canvas renderer as plan B. | Final (verified: PNG download works under the CSP in e2e) |
| D048 | Illustrations: hand-authored SVG with skin tone variables `--skin-1`, `--skin-2`, `--skin-3` (light, medium, deep, Indonesian range), under 15 KB each, registered in `public/illustrations/manifest.json`. | Prompt 7.1. | Final |
| D049 | The 3.4 MB hero background PNG is converted to an optimised WebP (and AVIF if smaller) at build time of assets in Phase 1; the original decoded file is kept outside the repo (it can always be re-extracted). | First-load performance on store tablets. | Final |
| D050 | The Chrome on-device `LanguageModel` (Prompt API) path of the prototype is dropped. | Unavailable on most store tablets and phones; the prompt mandates a server-side provider; its copy ("processed on this device") becomes false in the new design. | Final |

## Phases 1 to 7 (2026-11-26)

| ID | Decision | Reason | Status |
|---|---|---|---|
| D051 | D010 revised: a hand-written service worker (`public/sw.js`) instead of Serwist. | No build plugin needed with Next 16 and Turbopack; the caching rules are short and fully under our control (never cache API calls). | Final |
| D052 | D007 refined: one global stylesheet (`src/app/globals.css`) with namespaced classes instead of CSS Modules. | The prototype's tokens and class vocabulary port one to one; fewer files; print and PNG export styles stay in one place. | Final |
| D053 | CSP keeps scripts strict (nonce, `strict-dynamic`, `wasm-unsafe-eval` for MediaPipe only) and allows inline styles (`style-src 'self' 'unsafe-inline'`). | React style attributes and the DOM-to-image export need inline styles; style injection is far lower risk than script injection. | Final |
| D054 | Zod-free key module `src/domain/taxonomy.ts` for client bundles. | Zod 4 probes `new Function` at load, which the CSP blocks (a reported violation); the client never needs the schemas. | Final |
| D055 | The client generates the consultation UUIDv7 and the server accepts it idempotently (replaces part of D040). | Lets an interrupted create be retried and lets an offline consultation keep the same id when it syncs. | Final |
| D056 | The consultation row is created after the age step, not at the consent screen. | Prompt requires that the under-18 path stores nothing; consent is held in memory until then and stored together with the consultation. | Final |
| D057 | Offline mode: when the network fails, the flow finishes questionnaire-only on the device with the same domain code and a device-generated deletion code; `POST /api/consultations/offline-sync` recomputes and stores it (also finishing a consultation created online before the drop). | "Questionnaire-only mode must always work, including with no internet"; the server stays authoritative. | Final |
| D058 | Region polygons are convex hulls of canonical-model vertices inside simple frontal bounds, verified at 0 and plus or minus 35 degrees; side views draw only the near cheek and under-eye regions. | Deterministic, reproducible (`npm run regions:derive`), and avoids precise-looking overlays on foreshortened areas (anti-goal 1.4). | Final |
| D059 | Overlay tiles use `object-fit: contain`. | Every callout and the whole photo stay visible, and the photo and overlay layers align exactly at any aspect ratio. | Final |
| D060 | A finding gets one number shown on every angle that sees it; Key Findings are capped at five, sorted by severity then confidence. | Mirrors the expected-output layout (numbered callouts linked to findings) without duplicate numbers. | Final |
| D061 | E2E tests stub MediaPipe with canonical-model landmarks through a hook that exists only in a build made with `NEXT_PUBLIC_E2E=1` (`.next-e2e`), and feed Chromium's fake camera a synthetic skin-toned video. | Prompt 12.1 allows a stubbed detector; no face image is ever used; the production build has no hook. The real detector was verified separately under the CSP. | Final |
| D062 | Integration tests are black-box HTTP tests against the production build and a real PostgreSQL database (dev Docker), not mocked handlers. | Proves CSRF, cookies, roles, privileges, and cascades exactly as deployed. | Final |
| D063 | Inactivity timeout: `INACTIVITY_TIMEOUT_SECONDS` (90) on consent, result, and end screens; twice that on the other customer steps; none while capturing or analysing. | Prompt default for consent and result; shorter elsewhere would interrupt customers reading questions. | Final |
| D064 | Screenshots for documentation are JPEG; the downloadable infographic stays PNG. | Keeps the repository small; the PNG is the customer deliverable. | Final |
| D065 | AI usage rows record every attempt (including the retry), and the final attempt is marked `blocked` when the blocklist replaced model text. | Cost accuracy and a visible signal when the model drifts toward diagnostic wording. | Final |
| D066 | Admins can also run consultations (any active store); DAs only in assigned stores. | Lets the owner rehearse and demonstrate without a DA account. | Final |
