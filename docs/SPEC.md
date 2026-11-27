# Claude Code Master Prompt: URIAGE Skin Barrier Check

AI-Based Skin Analyzer and Skincare Recommendation for URIAGE at Guardian.
Owner: Andiar Rinanda Agastya (ITBS, PT Regenesis Indonesia). Requester: CMP Manager.
Document language: formal professional English. Customer-facing UI language: formal Indonesian with English skincare terms.

---

## 0. Your role and how to work

You are the lead engineer for this project. Build the system described below end to end, in phases, in a new application folder. Work autonomously inside each phase, then stop at the end of the phase, report, and wait for the owner to say "lanjut" before starting the next phase. If the owner says "lanjutkan semua", proceed through the remaining phases without stopping, but still produce the report of each phase.

Before writing any code, in Phase 0, read everything referenced in Section 2 and write the plan. Keep a task list and update it as you go. Commit at the end of each phase with a clear message.

### 0.1 Non-negotiable rules

1. **Secrets.** Never read, print, log, or commit `.env`, `.env.*` (except `.env.example`), `secrets/*`, or any key file. Never ask the owner to paste a key into the chat. All secrets are read from environment variables. Create `.env.example` with empty placeholders only. The owner will add `GEMINI_API_KEY` himself.
2. **No paid or metered calls.** Do not call the Gemini API (or any paid API) during development unless the owner explicitly says so in the chat. Development and tests use the deterministic `mock` AI provider. Real calls are enabled only by the owner setting `AI_PROVIDER=gemini` and supplying the key.
3. **No production access.** Do not run anything against any production or remote server. The owner runs all server commands himself. You only prepare the deployment files and a step-by-step `docs/DEPLOY.md`.
4. **Do not touch the originals.** The two reference files in the parent folder (the HTML prototype and the expected-output PNG) are read-only inputs. Work on copies.
5. **No real face photos in the repository.** Never commit face images, including test fixtures. Use synthetic placeholders or SVG silhouettes. The `eval/` folder is gitignored.
6. **No generative editing of faces.** Never use an image generation or image editing model on a customer's photo. All visual annotations are drawn deterministically by code on top of the unmodified photo.
7. **No dashes as punctuation** in documentation, comments, and UI copy (no em dash, no en dash). Use commas, colons, or parentheses.
8. **Language policy.** Documentation, code comments, commit messages, API names, and database names: formal professional English. Customer-facing UI text: formal Indonesian with English terms kept in English (for example skin barrier, moisturizer, cleanser, serum, flaking, redness, routine).
9. **Medical positioning.** The product gives an educational, visual-only assessment. It never diagnoses. Every result screen carries the disclaimer in Section 8.6. Never claim that the system measures or detects "skin barrier damage" from a photo. Use wording such as "indikasi" and "observasi visual".
10. **Ask only when blocked.** Decide sensible defaults yourself and record each decision in `docs/DECISIONS.md` with a one-line reason. Ask the owner only when a decision cannot be undone or needs information only he has (the open items in Section 14 already carry defaults).
11. **Minimal data.** Do not collect customer name, phone number, email, or address anywhere. The only customer attributes are an age range and the consultation answers.

---

## 1. Product definition

### 1.1 What we are building

A web application used by Dermo Advisors (DA) at URIAGE counters in Guardian stores, on a tablet or on the customer's phone, to run a "Skin Barrier Check" consultation:

1. Customer gives explicit privacy consent (this is the very first screen, before anything is captured or recorded).
2. Customer answers six skin questions, each with a relevant illustration.
3. Customer optionally takes three guided selfies (front, left, right).
4. The system classifies the skin barrier profile as **A. Stable**, **B. Stressed**, or **C. Fragile**, shows an infographic-style result with annotated photos and area-by-area observations, and recommends URIAGE products and a routine.
5. The DA records the consultation outcome (purchase, SKU count, basket value, reward, notes) in a database.
6. Management can view and export the records.

Reference for the experience: La Roche-Posay Spotscan+ (https://www.larocheposay.co.id/event/spotscan-plus): three selfies (front, left, right), a short skin questionnaire, graded analysis, and a personalised routine. Our version differs in one important way: consent and privacy are explicit and first.

Reference for the result layout: the expected-output PNG ("Hairline Progress Analysis 2019 vs 2026"). Reproduce its structure for the face and skin barrier case: annotated photo(s) with numbered callouts, Key Findings, area-by-area overlay, feature comparison table, overall impression, realistic next steps, timeline, and a "visual assessment only, not a medical diagnosis" footer.

### 1.2 Goals

- A flawless, fast, touch-friendly consultation flow that a DA can run in about 3 to 5 minutes.
- Questionnaire-only mode must always work, including with no internet and with no camera.
- Photo analysis improves the result and the visual, but never blocks the consultation.
- Auditable, privacy-first data handling suitable for Indonesian PDP Law (UU 27/2022).
- Low operating cost: well under one US cent per photo analysis.

### 1.3 Non-goals

- No medical diagnosis, no disease detection, no treatment advice beyond the recommended cosmetic routine.
- No training of a custom model and no face dataset collection in this project.
- No customer accounts, loyalty, e-commerce checkout, or marketing data capture.
- No storage of face photos (a feature flag stub may exist, disabled and unimplemented beyond the flag).

### 1.4 Anti-goals (failure even if it technically works)

- Any screen that captures a photo or records an answer before consent.
- A result that sounds like a diagnosis.
- Overlays that look precise but are misplaced or invented.
- A flow that stops working when the AI call fails or the network drops.
- Text in the UI that says the photo is processed only on the device (it is sent to a cloud AI in photo mode, and the consent text must say so honestly).

---

## 2. Inputs to read first (Phase 0)

The project folder (parent of the app folder) contains:

- `URIAGE_Skin_Barrier_Check_Standalone.html` (about 5.6 MB because of embedded base64 assets, 328 lines). Single-file prototype. Contains the CSS variables and Uriage blue theme, the screens (welcome, optional photo, quiz of 6 questions, result, DA record outcome), the `products` object, the `questions` array, `calculateResult()`, `renderReco()`, `updateSummary()`, the photo flow that uses Chrome's on-device `LanguageModel` Prompt API, `saveOutcome()` (localStorage key `uriageBarrierOutcomes`), and `exportCSV()`.
- `Hairline Progress Analysis_ 2019 vs 2026(Example for Expected Output).png`. The target infographic layout.

How to read the HTML safely: do not print the base64 blobs into your context. Use `sed`, `cut`, or a script to produce a stripped copy (replace `data:` URIs with placeholders) and read that. Extract the embedded assets into files (logo, product images) into `skin-barrier-app/public/assets/` with sensible names and record their provenance in `docs/ASSETS.md`. Brand assets stay the property of URIAGE and are used only for this internal tool.

Capture from the prototype, exactly, into `docs/REFERENCE_EXTRACT.md`:

- The six questions, their options, and the score of each option.
- The scoring thresholds (five scored questions, 0 to 3 each, total 0 to 4 Stable, 5 to 9 Stressed, 10 to 15 Fragile; the sixth question selects the main concern: barrier, blemish, darkspot, dry).
- The full product map (Eau Thermale, Cica Daily Serum, Cica Daily Gel-Cream, Bariéderm Cica-Cream, Hyséac Cleansing Gel, Hyséac 3-Regul+, Dépiderm Booster Serum, Xémose C8+ Balm, and any others) and which product is recommended for which profile and concern.
- The outcome fields: timestamp, store, da, profile, score, concern, purchase, skuCount, basket, reward, notes.
- The CSS design tokens (`--blue:#003A8C`, `--aqua:#3DBBEE`, state colors).

If something in this prompt conflicts with the prototype's business rules (scores, thresholds, product mapping), the prototype wins, and you record the conflict in `docs/DECISIONS.md`.

Also read, if reachable read-only, the sibling Tractivity repository for deployment conventions (Docker, reverse proxy, PostgreSQL usage, auth patterns): `C:\01_Workspace\Projects\App for Uriage Guardian`. Reuse conventions, not code, and never modify it. If it is not reachable, proceed with the defaults below.

---

## 3. Architecture and stack (defaults, record deviations in DECISIONS.md)

| Concern | Decision |
|---|---|
| Repository | New git repo in `skin-barrier-app/` inside the project folder. Originals stay outside it. Branch `main`, work on `develop`. |
| Framework | Next.js (current stable, App Router) with TypeScript strict mode, one deployable service. |
| UI | React with CSS variables ported from the prototype. Tailwind is allowed if it keeps the look identical; otherwise plain CSS modules. Mobile-first, tablet landscape and phone portrait, minimum touch target 48 px. |
| Database | PostgreSQL 16. ORM: Drizzle or Prisma (pick one, justify in DECISIONS.md). Versioned migrations and a seed script. |
| Validation | Zod schemas shared by client and server. |
| Face landmarks | MediaPipe Face Landmarker (Tasks Vision, 478 landmarks), running in the browser. Self-host the WASM files and the `.task` model under `public/vendor/` (no CDN at runtime, because store tablets may be offline or restricted). Verify and record the license and source URL. |
| AI provider | Google Gemini API via the official Google GenAI SDK, behind a provider interface with two implementations: `mock` and `gemini`. See Section 9. |
| Auth | DA and admin accounts, username plus password (argon2id or bcrypt), httpOnly secure SameSite cookie sessions, CSRF protection, login rate limiting. Roles: `admin`, `da`. |
| Offline | Service worker (PWA) caches the app shell, the illustrations, and the MediaPipe assets. Outcome records and finalised consultations queue in IndexedDB and sync when online. |
| Packaging | `Dockerfile` (multi-stage, non-root) and `docker-compose.yml` (app + postgres with a named volume). Resource-light: the target server is shared and has no GPU. |
| Quality | ESLint, Prettier, Vitest (unit), Playwright (e2e), `npm run check` runs lint, typecheck, unit tests. |
| Observability | Structured JSON logs without personal data, `/api/health`, and an `ai_usage` table for cost tracking. |

Repository layout (adjust if needed, document it in `CLAUDE.md`):

```
skin-barrier-app/
  CLAUDE.md                 project memory for future Claude Code sessions
  README.md                 overview and local setup
  docs/                     PLAN, DECISIONS, ARCHITECTURE, PRIVACY, API, DEPLOY, EVALUATION, ASSETS, REFERENCE_EXTRACT
  prompts/                  versioned AI prompts, e.g. skin_observation.v1.md
  public/{assets,vendor,illustrations}/
  src/app/                  routes and API handlers
  src/components/
  src/copy/id.ts            ALL customer-facing Indonesian strings and the consent text (single source)
  src/domain/               pure logic: scoring, fusion, recommendation, regions (no I/O)
  src/server/               db, auth, ai providers, rate limit, audit
  src/lib/                  client helpers: camera, landmarks, quality gate, canvas renderer, offline queue
  db/migrations/ db/seed/
  eval/                     gitignored photos, committed scripts and README
  tests/{unit,e2e}/
  scripts/                  purge.ts, create-admin.ts, import-stores.ts, export helpers
  .env.example  Dockerfile  docker-compose.yml
```

---

## 4. User flow and screens

All strings come from `src/copy/id.ts`. Provide a progress indicator, a back button where safe, and an inactivity timeout (default 90 seconds on result and consent screens, configurable) that wipes all in-memory customer state and returns to the welcome screen. "Mulai Konsultasi Baru" always wipes memory, revokes object URLs, and clears canvases.

### 4.1 Screen sequence

1. **Login and store selection (DA)**. DA signs in once per device session, picks the store (remembered per device), and sees "Mulai Konsultasi".
2. **Welcome**. Short value statement, estimated duration, and a single button to continue.
3. **Consent (first data step, hard gate)**. See Section 10. Nothing is captured, no camera permission is requested, no answer is saved, and no consultation row exists until consent is given.
4. **Age range**. "Di bawah 18 tahun" ends the flow politely (the tool is for adults; no photo, no data stored; suggest consulting a doctor or asking a parent or guardian). Otherwise ranges 18-24, 25-34, 35-44, 45-54, 55+.
5. **Questionnaire (6 questions)**. One question per screen, large option cards, each with a distinct illustration (Section 7). Immediate selection feedback, auto-advance with a short delay, and an easy "Sebelumnya".
6. **Photo (optional)**. Choice: "Tambahkan analisis foto" or "Lanjut tanpa foto". Photo consent B (Section 10) must be given here if not already given at step 3. Guided capture of front, left, right with live feedback (Section 8.1). Retake per angle.
7. **Analyzing**. Calm progress state, a hard timeout (default 25 seconds), and automatic fallback to questionnaire-only with a clear message if the AI call fails.
8. **Result (infographic)**. Section 8.5. Actions: download PNG, print, "Catat Hasil Konsultasi", "Konsultasi Baru".
9. **Catat Hasil Konsultasi (DA only)**. Outcome form (Section 11.3). Works offline with a retry queue.

### 4.2 Interaction quality bar

Smooth transitions (respect `prefers-reduced-motion`), no layout shift, instant feedback, all controls reachable by keyboard, visible focus, contrast at least WCAG AA, screen reader labels in Indonesian, no horizontal scroll at 360 px width, and a landscape tablet layout that uses a two-column result view. Keep the visual identity of the prototype (Uriage blue, aqua accents, rounded cards); improve spacing, motion, and clarity without redesigning the brand look.

---

## 5. Questionnaire and scoring

### 5.1 Content

Translate the six prototype questions into formal Indonesian, keeping skincare terms in English where natural (for example "skin barrier", "tight", "flaking", "redness", "moisturizer"). Keep option scores identical to the prototype. Example of the tone: "Apakah kulit Anda terasa tertarik (tight) setelah mencuci muka?". Preserve the meaning of each question exactly; if a translation could change the clinical meaning, note it in DECISIONS.md for CMP review.

Optionally add (behind the feature flag `SAFETY_QUESTION_ENABLED`, default off, flagged for CMP approval) one safety screening question: pain, bleeding, swelling, or rapidly spreading rash. A positive answer does not alter the score. It shows a gentle "disarankan berkonsultasi dengan dokter" notice on the result.

### 5.2 Scoring v2 (pure functions in `src/domain/`, fully unit tested)

- `scoreQuestionnaire(answers)` returns total (0 to 15 over the five scored questions), `questionnaireProfile` (A Stable 0 to 4, B Stressed 5 to 9, C Fragile 10 to 15), and `concern` from question six.
- `fuseWithPhoto(questionnaireProfile, photoSignal)` returns the final profile and the basis label. Fusion rule (conservative, documented in `docs/ARCHITECTURE.md`):
  - Photo is used only if the photo quality gate passed on at least the front image and the model confidence is at or above the configured threshold (default 0.6).
  - The photo can raise the profile by at most one level (A to B, B to C) when the aggregated photo severity is high enough (thresholds configurable). The photo can never lower a profile.
  - If photo data is missing, low quality, or low confidence, the final profile equals the questionnaire profile.
  - The final profile is always computed by this code, never directly by the language model.
- The result stores both the questionnaire profile, the photo signal, the final profile, and the `basis` (`questionnaire` or `questionnaire_and_photo`) so the DA and management can audit it.
- The thresholds and weights live in one config object with a version string (`scoring_version`) that is stored with every result.

---

## 6. Recommendation engine

- Seed the `products` table from the prototype's product map (SKU code, name, category, short Indonesian description, image, active flag).
- `recommend(profile, concern)` is a pure function that reproduces the prototype's mapping exactly, then adds a structured routine: morning steps and evening steps (cleanser, treatment or serum, moisturizer, sun protection only if a Uriage sun product exists in the map, otherwise omit), and a "follow up" suggestion (re-check in 2 to 4 weeks, configurable).
- Fragile profile: prioritise repair and soothing products, keep the routine short, and show the gentle doctor-consultation suggestion when redness or flaking severity is high.
- Admin can toggle product `active` and edit the Indonesian description. Recommendations only ever include active products.
- Do not invent product claims. Product descriptions come from the prototype or from CMP-supplied copy. If copy is missing, use a neutral placeholder and list it in `docs/OPEN_ITEMS.md`.

---

## 7. Visual assets

### 7.1 Question illustrations (six, plus profile visuals)

Create original SVG illustrations (no stock photos, no copied artwork, no real faces, no use of third-party characters or brand figures). One illustration per question, directly depicting the symptom, for example: a taut stylised face with tension lines for "kulit terasa tertarik", a face with flake particles for "kulit mengelupas", a face with red tinted cheeks for "kemerahan", and so on, matching the actual six prototype questions.

Requirements: one consistent style (flat or soft gradient line art in the Uriage blue and aqua palette), inclusive skin tones (provide at least three tone variants selectable by CSS variable, so the illustration is relatable to Indonesian customers), accessible (`role="img"` with an Indonesian `aria-label`), small (under 15 KB each), and animated subtly (optional, respecting reduced motion). Place in `public/illustrations/` and register in a manifest used by the questionnaire component.

Also create three profile visuals for Stable, Stressed, and Fragile (for example a barrier "wall" metaphor: intact, stressed, cracked), used on the result page.

### 7.2 No generative image API

All illustrations are authored by you as SVG. Do not call any image generation API. If the owner later wants painted or photographic illustrations, that will be a separate request.

---

## 8. Photo analysis pipeline

Architecture: **hybrid, deterministic where it matters.**

```
camera -> client quality gate (MediaPipe landmarks) -> downscale + EXIF strip
      -> server -> AI provider (Gemini, structured JSON) -> validated observations
      -> fusion (code) -> result
      -> client canvas draws overlay from landmarks + observations (photo pixels unchanged)
```

### 8.1 Guided capture and client-side quality gate

- Use `getUserMedia` (front camera, ideal 1280x960), a live preview with a face guide oval, and real-time hints in Indonesian ("Wajah lebih ke tengah", "Cari tempat lebih terang", "Lepaskan kacamata", "Tahan posisi").
- Run MediaPipe Face Landmarker in the browser. Checks before the shutter is enabled: exactly one face; face bounding box covers a sensible portion of the frame; centred; brightness within range (mean luminance on the face region); sharpness above a threshold (variance of Laplacian on the face crop); yaw within the angle target (front about 0 degrees plus or minus 10, left and right roughly 25 to 45 degrees; compute yaw and roll from landmarks); no strong colour cast and no heavy filter heuristics where feasible.
- Provide a file-upload fallback (camera denied or unsupported) that runs the same checks on the uploaded image.
- Capture the frame to a canvas, downscale to a maximum 1024 px on the long edge, re-encode as JPEG quality 0.85 (this removes EXIF and location metadata), keep the landmarks of the captured frame in memory for the overlay.
- All thresholds are constants in one file with comments, and are tuned during evaluation (Section 12).

### 8.2 Server analysis endpoint

`POST /api/consultations/:id/photos/analyze` (multipart: image, angle). Server checks: authenticated DA session, consultation exists and has photo consent, size and MIME limits, magic-byte check, per-consultation attempt cap (3 angles plus 3 retries total), global daily cap, and per-IP and per-session rate limit. The image is held in memory only, sent to the AI provider, and discarded. Never write the image to disk, logs, or the database. Return only the validated structured observation (Section 8.3).

### 8.3 AI observation schema (Zod, enforced with the provider's structured output mode and validated again server side)

```
{
  "photo_quality": { "usable": boolean, "issues": ["too_dark"|"too_bright"|"blurry"|"heavy_filter"|"makeup_heavy"|"occluded"|"multiple_faces"|"no_face"|"color_cast"], "confidence": number 0..1 },
  "regions": [
    { "region": "forehead"|"left_cheek"|"right_cheek"|"nose"|"chin"|"perioral"|"under_eye_left"|"under_eye_right",
      "visible": boolean,
      "observations": [ { "type": "redness"|"flaking"|"dryness_texture"|"shine_oiliness"|"blemish"|"dark_spot"|"dullness"|"none"|"unclear",
                          "severity": 0|1|2|3, "confidence": number 0..1 } ],
      "note_id": string   // one short Indonesian sentence, descriptive only, no diagnosis
    }
  ],
  "overall": { "summary_id": string, "confidence": number 0..1 }
}
```

Rules enforced by the prompt and by post-validation: describe only what is visible; use `unclear` when lighting, makeup, or angle prevents a judgement; never name a disease; never state a cause; never recommend a product (recommendations come from code); output Indonesian text only in the `note_id` and `summary_id` fields. Post-validation rejects or downgrades any note containing diagnostic or medical-condition terms (maintain a blocklist, for example eczema, dermatitis, rosacea, infection, and similar), and falls back to a generic neutral note.

### 8.4 Prompt and model configuration

- Prompt file: `prompts/skin_observation.v1.md`, versioned; store `prompt_version` and `model` with every analysis.
- Temperature 0, structured JSON output, a low media resolution setting if the SDK supports it (verify the current parameter in the docs, and keep images small).
- Model ID from `GEMINI_MODEL` (default: a current stable Flash-class vision model, for example `gemini-2.5-flash`; also support `gemini-2.5-flash-lite`). Before coding the provider, read the current official Gemini API documentation (model IDs, SDK, structured output, image input, pricing, data-use terms) and record what you found in `docs/DECISIONS.md`. Model IDs and prices change, so nothing about them may be hard-coded outside configuration.
- Use the paid tier only. Document that free-tier Gemini data may be used to improve Google products, so the project must be configured with a billing-enabled project, and the owner must confirm this before real use (Section 14).

### 8.5 Result page (infographic)

Mirror the expected-output structure, adapted to skin barrier:

1. Header: title "Skin Barrier Check", date, store (no customer identity).
2. **Profile badge**: A Stable, B Stressed, or C Fragile, with the profile visual and a one-paragraph explanation in plain Indonesian.
3. **Annotated photos**: front, left, right, each with region polygons tinted by severity (use the prototype's good, warn, fragile colours with sufficient contrast), thin leader lines, and numbered callouts. A toggle shows or hides the overlay. Overlay geometry comes from MediaPipe landmarks (region polygons defined once in `src/domain/regions.ts` and verified visually on several faces). For side views, draw only regions that are visible and reliable.
4. **Key Findings**: three to five cards linking each callout number to a short Indonesian observation.
5. **Area by area table**: region, observation, level (Ringan, Sedang, Tinggi, or Tidak jelas), and basis (kuesioner or foto).
6. **Comparison table**: questionnaire result versus photo observation versus final profile, to be transparent about how the final result was reached.
7. **Overall impression**: two or three sentences.
8. **Rekomendasi Produk URIAGE**: product cards (image, name, why), grouped as morning and evening routine.
9. **Next steps and timeline**: realistic expectations, for example start the routine, a re-check in 2 to 4 weeks, and see a doctor if irritation persists or worsens.
10. Footer with the disclaimer (8.6) and a short code for data deletion requests (Section 10.5).

Questionnaire-only results use the same page without photo sections, and say so clearly.

Download: render the whole infographic to a PNG on the client (canvas or an SVG-to-canvas pipeline, no server round trip, no photo upload) and provide a print stylesheet. The PNG is a customer take-away. Do not create any public shareable URL.

### 8.6 Disclaimer (exact intent, final wording in `src/copy/id.ts`, pending brand and regulatory approval)

"Hasil ini merupakan penilaian visual dan edukatif, bukan diagnosis medis. Untuk keluhan kulit yang menetap, perih, bengkak, atau memburuk, silakan berkonsultasi dengan dokter."

---

## 9. AI provider layer and cost control

- Interface `SkinVisionProvider { analyze(image, angle, context): Promise<Observation> }` with `MockProvider` (deterministic, seeded by angle and a simple image hash, covers all severities and failure modes: timeout, invalid JSON, low confidence, unusable photo) and `GeminiProvider`.
- `AI_PROVIDER=mock|gemini` (default `mock`). The app must start and pass all tests with no key.
- One automatic retry on invalid JSON or transient error, then fallback to questionnaire-only. Never retry on a quality failure.
- Record every call in `ai_usage`: timestamp, consultation id, provider, model, prompt version, input tokens, output tokens, latency, status, estimated cost (computed from configurable prices in env, never hard-coded), no image content.
- Guards: `AI_DAILY_CALL_CAP`, `AI_MONTHLY_BUDGET_USD` (soft stop that disables photo analysis and tells DAs "analisis foto sementara tidak tersedia"), and an admin kill switch (`AI_ENABLED` setting in the database, togglable from the admin page).
- Admin page "Penggunaan AI": calls per day, tokens, estimated cost, error rate, and average latency.
- Estimated cost expectation to verify during evaluation: under one US cent per photo analysis. If measurement shows otherwise, report it.

---

## 10. Privacy, consent, and security

Indonesian law context to design for (the owner will have this reviewed by Legal; you implement the mechanics): UU PDP 27/2022 treats facial images as biometric data and health-related data as specific personal data, requiring explicit, informed, specific, and unambiguous consent that can be evidenced. A DPIA is advisable before pilot. You are not a lawyer; flag items for legal review in `docs/PRIVACY.md`.

### 10.1 Consent screen (first data step)

Plain Indonesian, short, layered. Two separate, unticked checkboxes plus a clear decline path:

- **Consent A (required to continue)**: processing of questionnaire answers and the resulting skin profile for this consultation and for aggregated service analysis by PT Regenesis Indonesia and URIAGE.
- **Consent B (required only for photo analysis, can be given later at the photo step)**: capture of face photos, transfer of the photos to a third-party cloud AI service (Google) for analysis, possibly processed outside Indonesia, with no storage of the photos by us, and the retention of the structured analysis result only.

The screen must also state: purpose, what is not collected (no name or contact), who the controller is (PT Regenesis Indonesia, with a contact placeholder from env), how long data is kept (default 24 months, configurable), the right to withdraw and to request deletion, and a link to the full privacy notice page (`/privasi`). Buttons: "Saya Setuju dan Lanjutkan" (enabled only when A is ticked), "Lanjut Tanpa Foto" (A only), and "Tidak Setuju" (ends the session without storing anything).

Consent text is a versioned record: table `consent_versions` (version, language, full text, sha256, status `draft|approved`, effective date). The consent text shipped now is a **DRAFT for Legal review**. While `CONSENT_APPROVED=false`, show a visible "DRAFT, belum disetujui Legal" banner to DAs and admins (not to customers) and log a startup warning. Document in `DEPLOY.md` that the pilot must not start until it is approved.

### 10.2 Consent evidence

On consent, create the consultation and a `consent_records` row: consultation id, consent version id, A and B booleans, timestamp, store id, DA id, user agent hash. No raw IP address (store a salted hash only if needed for abuse control, short retention).

### 10.3 Photo handling

Memory only, as in 8.2. The client never uploads originals beyond the downscaled JPEG. The optional "store photo" capability is out of scope; include only a disabled feature flag and a note in `PRIVACY.md` that enabling it would require a new consent and a new legal review.

### 10.4 Data minimisation and retention

Store: age range, answers, scores, structured observations, final profile, recommended SKUs, outcome fields, and technical metadata. `scripts/purge.ts` deletes consultations older than the retention period (dry run by default, `--apply` to execute) and keeps anonymised aggregates if configured. The owner runs it himself.

### 10.5 Erasure and withdrawal

Every result shows a short deletion code (8 characters, unambiguous alphabet, stored as a hash). A customer who asks the DA or Regenesis to delete their record can be served by admin using the code or consultation id. `DELETE /api/admin/consultations/:id` removes the consultation, answers, analyses, outcome, and marks the consent record as withdrawn (the consent evidence row is retained in minimal form for legal accountability, documented). Log deletions in `audit_log`.

### 10.6 Application security

Argon2id or bcrypt hashing, secure session cookies, CSRF protection, strict input validation, output encoding, parameterised queries, security headers (CSP that allows only self plus the Gemini API through the server, HSTS, no sniffing, frame denial, a restrictive Permissions-Policy that allows camera for self only), rate limiting, upload limits, dependency audit in `npm run check`, and audit logging for logins, admin changes, exports, and deletions. Camera permission is requested only after consent B and only at the photo step.

---

## 11. Backend API and database

### 11.1 Endpoints (all JSON, versionless under `/api`, documented in `docs/API.md`)

- `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/me`
- `GET /api/stores`, `GET /api/products`
- `POST /api/consultations` (body includes consent payload; creates consultation and consent record)
- `PUT /api/consultations/:id/answers`
- `POST /api/consultations/:id/photos/analyze`
- `POST /api/consultations/:id/result` (server computes the authoritative result from stored answers and analyses, returns the result payload and deletion code)
- `POST /api/consultations/:id/outcome` (idempotent, supports an `Idempotency-Key` header for the offline queue)
- `GET /api/admin/outcomes` (filters: date range, store, DA, profile; pagination)
- `GET /api/admin/summary` (counts per profile, conversion rate, average basket, average SKU count, consultations per store and per DA)
- `GET /api/admin/export.csv` (UTF-8 with BOM for Excel; columns: consultation_id, timestamp, store, da, age_range, profile, basis, score, concern, purchase, sku_count, basket_idr, reward, notes)
- `GET /api/admin/ai-usage`, `POST /api/admin/settings` (kill switch, thresholds that are safe to change)
- Admin CRUD (minimal): users, stores, products (`active`, description). `DELETE /api/admin/consultations/:id`.
- `GET /api/health`

### 11.2 Tables (sketch, finalise in migrations)

`stores`, `users` (role, store assignments, password hash, active, last login), `consent_versions`, `consent_records`, `consultations` (id, store, da, age_range, status, started_at, finished_at, scoring_version, deletion_code_hash, deleted_at), `answers`, `photo_analyses` (consultation, angle, observation JSON, provider, model, prompt_version, quality_usable), `results` (questionnaire score and profile, photo signal, final profile, basis, concern, recommended SKUs, scoring_version), `products`, `outcomes` (consultation, purchase, sku_count, basket_idr, reward, notes, recorded_by, recorded_at), `ai_usage`, `app_settings`, `audit_log`. Use UUIDs, `timestamptz`, foreign keys, sensible indexes (store, date, profile), and check constraints for enums.

### 11.3 Outcome form ("Catat Hasil Konsultasi")

Fields mirror the prototype: store (preselected), DA (preselected), purchase (ya atau tidak), jumlah SKU, nilai keranjang (Rp, numeric input with formatting), reward (dropdown from env or settings), catatan. Validate, save with idempotency, show a confirmation, and return the DA to a fresh welcome screen. Import of any existing localStorage records from the prototype is out of scope.

### 11.4 Seeds

Seed one admin (created by `scripts/create-admin.ts`, password prompted interactively or read from an env variable, never hard-coded), the products, the consent draft, and a store list. Store master import via CSV in `scripts/import-stores.ts` (the owner will supply the real list; the Tractivity project already has a store master, align the naming if reachable).

---

## 12. Testing and evaluation

### 12.1 Automated

- Unit (Vitest): scoring thresholds at every boundary (4/5 and 9/10), fusion rule (photo can raise at most one level, never lower, ignored on low quality), recommendation mapping equals the prototype's, Zod schemas, diagnostic-term blocklist, CSV export format, consent gating logic.
- API tests: consent required before any data write, auth and role enforcement, rate limit, idempotency, deletion cascade.
- E2E (Playwright, mock AI provider): full happy path with photo (using a synthetic camera stream or the upload fallback with a non-face placeholder where MediaPipe is stubbed), questionnaire-only path, decline-consent path (nothing stored), under-18 path (nothing stored), AI failure fallback, offline outcome queue, mobile viewport and tablet viewport screenshots.
- Accessibility check on key screens.

### 12.2 Evaluation harness for the real model (build now, run later)

`eval/` contains a README and scripts to run a labelled set of consenting volunteers' photos (owner collects 50 to 100, never committed) against one or more models and prompt versions. Output a report: schema validity rate, agreement with DA labels per region, calibration of confidence, behaviour on poor photos (must say `unclear`), stability across repeated runs, latency, tokens, and estimated cost. Support side-by-side comparison of `gemini-2.5-flash-lite` and `gemini-2.5-flash` (and any other configured model). The harness must refuse to run unless `AI_PROVIDER=gemini` and an explicit `--confirm-paid` flag are given, and it prints the expected number of calls first.

---

## 13. Phases and acceptance criteria

Stop after each phase, run `npm run check`, commit, and report using Section 15.

**Phase 0: Recon and plan.** Read the inputs (Section 2). Produce `docs/REFERENCE_EXTRACT.md`, `docs/PLAN.md` (architecture, risks, decisions), `docs/DECISIONS.md`, and `docs/OPEN_ITEMS.md`. Read the current Gemini API docs and record findings. Confirm the stack choice. No application code yet except the empty scaffold decision.
Accept: the six questions, scoring, product map, and outcome fields are captured exactly; plan reviewed by the owner.

**Phase 1: Foundation.** Scaffold the app, tooling, Docker files, `CLAUDE.md`, `.env.example`, database schema and migrations, seeds, auth, roles, store selection, health endpoint, CI-style `npm run check`.
Accept: `docker compose up` brings up app and database locally; admin can log in; migrations and seeds run clean; tests green.

**Phase 2: Consent, questionnaire, and result without photo.** Welcome, consent (versioned, draft), age gate, six translated questions with SVG illustrations, scoring v2, recommendation engine, questionnaire-only result page in the final visual style, data stored in the database, inactivity wipe.
Accept: nothing is stored before consent; decline and under-18 paths store nothing; result matches the prototype's profile for every answer combination (property test comparing with a port of the prototype's logic); e2e green.

**Phase 3: Outcomes and admin.** Outcome form with idempotency and offline queue, admin dashboard (summary, filters, table), CSV export, user and product management, audit log.
Accept: outcomes saved and exported with the agreed columns; roles enforced; offline submit syncs when back online.

**Phase 4: Photo capture and quality gate (mock AI).** Camera flow, MediaPipe self-hosted, guidance, quality gate, upload fallback, downscale and EXIF strip, region polygons, overlay renderer with mock observations, infographic photo sections, PNG download.
Accept: overlays align on test faces in the three angles (verify with screenshots and describe them in the report; the owner will confirm on real faces); works offline after first load; no photo leaves the browser in this phase except to the mock endpoint.

**Phase 5: AI provider and fusion.** Provider interface, Gemini implementation (verified against the current official docs), prompt v1, structured output validation, blocklist, fusion, cost logging and caps, admin AI usage page, kill switch, fallbacks.
Accept: all behaviour proven with the mock provider including failure modes; the Gemini provider compiles and is covered by contract tests using recorded or fabricated responses; no real call has been made. Tell the owner exactly how to enable real calls (key in env, `AI_PROVIDER=gemini`) and wait for his go-ahead before any live test.

**Phase 6: Hardening.** Security headers and CSP, rate limits, deletion and purge scripts, privacy notice page, PWA caching, accessibility pass, performance budget (first load and interaction targets recorded), error boundaries, final copy review in `src/copy/id.ts`.
Accept: security checklist in `docs/PRIVACY.md` complete; Lighthouse accessibility at least 90 on key screens; e2e green.

**Phase 7: Evaluation harness and handoff.** `eval/` scripts and README, `docs/DEPLOY.md` (exact commands for the owner to run, reverse proxy example, subdomain placeholder, backup and restore of the database, rollback), `docs/EVALUATION.md`, runbook for DAs (one page, Indonesian), final report with open items.
Accept: a person who has not seen the project can deploy from `DEPLOY.md`; the owner has everything needed to run the pilot in one or two stores once Legal approves the consent.

---

## 14. Open items for the owner (use these defaults, do not block on them)

1. Gemini paid-tier project and API key: owner supplies `GEMINI_API_KEY`. Default model `gemini-2.5-flash`, compared against `gemini-2.5-flash-lite` in evaluation.
2. Consent and privacy text: draft by you, final approval by Legal. Brand and regulatory approval of the "skin barrier" wording and of the use of the URIAGE brand and product copy.
3. Retention period default 24 months, adult-only (18+).
4. Hosting target: the Regenesis server alongside Tractivity, a subdomain to be decided (use a placeholder), container ports configurable through env.
5. Real store list, DA accounts, and reward options: owner supplies later; seeds use fixtures.
6. Optional safety screening question (5.1): off until CMP approves.
7. QR self-scan mode (customer scans a QR and uses their own phone, like Spotscan+): not in Phase 0 to 7. Design the consultation API so a single-use, short-lived token could start a customer-driven session later, and note it in `docs/ARCHITECTURE.md` as a future extension.
8. Evaluation photo set of 50 to 100 consenting volunteers with DA labels: owner collects.

Record any further assumption in `docs/OPEN_ITEMS.md`.

---

## 15. Reporting format after every phase

Keep it short and concrete, in English, in this order: what was built; how to run it (exact commands); acceptance criteria with pass or fail; decisions made (with the DECISIONS.md entries); risks and open questions; what the next phase will do. Include the output of `npm run check` and the list of files added or changed. Do not paste secrets, base64 blobs, or large logs.

Begin with Phase 0 now.
