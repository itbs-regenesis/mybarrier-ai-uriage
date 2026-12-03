# Privacy and security

Context: Indonesian Personal Data Protection Law (UU PDP No. 27 of 2022). Facial images are biometric data and health-related data is specific personal data; processing needs explicit, informed, specific, unambiguous, and evidenced consent. This document describes the mechanics as built. **It is not legal advice**: items marked **[LEGAL]** need review by Legal before the pilot, and a DPIA is advisable.

## 1. Roles

- Controller: PT Regenesis Indonesia (contact from `PRIVACY_CONTACT`, default regenesis.co.id), in cooperation with URIAGE. **[LEGAL]** Confirm whether URIAGE is a joint controller or a recipient of aggregated reports only.
- Processor for photo analysis: Google (Gemini API, Paid Services, Data Processing Addendum). Paid-tier prompts and responses are not used to improve Google products; they are logged for a limited period for abuse detection and may be stored transiently or cached in any country where Google operates (Gemini API Additional Terms, read 2026-11-26). **[LEGAL]** Cross-border transfer basis and DPA acceptance.
- Hosting: the Regenesis server (self-hosted Docker).

## 2. Data inventory

| Data | Where | Retention | Notes |
|---|---|---|---|
| Age range | `consultations.age_range` | 24 months (configurable) | Ranges only; under 18 is never stored |
| Questionnaire answers and safety answer (if enabled) | `answers` | 24 months | Option indexes and scores |
| Structured photo observations | `photo_analyses.observation` | 24 months | Region, type, severity, confidence, location boxes of skin findings (D085), short descriptive Indonesian notes. No image, no landmarks |
| Result (scores, profile, basis, recommended SKUs) | `results` | 24 months | With `scoring_version` |
| Outcome (Guardian store, DA name, purchase, SKU count, basket, reward, notes) | `outcomes` | 24 months | Store and DA chosen from fixed lists; notes are DA free text and the form asks for no personal data |
| Consent evidence | `consent_records` | data retention plus 12 months (`CONSENT_EVIDENCE_EXTRA_MONTHS`) **[LEGAL]** | Consent version, A and B, timestamps, keyed hash of the user agent; kept in minimal form after erasure |
| AI usage ledger | `ai_usage` | not purged (cost accounting) | Tokens, latency, status, cost; no content, no image |
| Audit log | `audit_log` | append only | Admin logins, settings, product changes, exports, deletions, emails sent (consultation id and size only, never the address), lead exports (row count only) |
| Customer lead (optional): name, phone, email, marketing opt-in, consent version, when the report was sent | `leads` | 24 months, with the consultation | Only what the customer chooses to give, with consent (D115, D116); never logged or audited |
| Emailed PDF | memory only | none | Used for one send through the email provider, never written to the database, disk, or logs |
| Client address | memory only | daily rotating salt | Keyed hash for rate limiting; never written anywhere |

**Never stored**: home address, date of birth, raw IP address, face photo, face landmarks, the emailed PDF. There are no user accounts (event edition).

**On the device** (store tablet): during a consultation, photos and landmarks live in browser memory only and are discarded by "Mulai Konsultasi Baru", the inactivity timeout, or closing the page. The app is online only (D081): nothing is stored on the device (no outbox, no service worker cache).

## 3. Consent mechanics

- Consent is the first data step. No camera permission, no answer, and no database row before consent A.
- Two separate unticked checkboxes, both required (D067): A (questionnaire and profile, plus aggregated service analysis) and B (photo capture, transfer to Google, possible processing outside Indonesia, no storage of photos, storage of structured results only).
- Without both, or with "Tidak Setuju", the consultation ends and nothing is stored.
- Contact consent (D116) is asked on the outcome page only when a name, phone, or email is entered: a required checkbox for storing the contact data (and emailing the report with photos on request) and a separate optional checkbox for product information and promotions. Both stay unticked until the customer agrees.
- The full consent text, including the two contact checkboxes, is versioned in `consent_versions` with its SHA-256; each lead keeps the version. The seed refuses to run if the text in `src/copy/id.ts` changed without a new version string.
- The shipped text is **DRAFT v0.3** **[LEGAL]**. While `CONSENT_APPROVED=false`, the DA outcome form and the admin pages show a "DRAFT" banner. The pilot must not start before approval (DEPLOY.md).
- Age gate: "Di bawah 18 tahun" ends the flow before any data is sent. **[LEGAL]** Confirm 18 as the threshold.

## 4. Photo handling

1. Captured on the device, redrawn on a canvas, downscaled to at most 1024 px, re-encoded as JPEG 0.85 (this drops EXIF and location metadata).
2. Sent to `POST /photos/analyze`; the server checks consent B, type, magic bytes, size, attempt caps, and AI availability; the image stays in process memory for one call to the provider and is released. It is never written to disk, logs (redaction list plus the rule not to log it), or the database.
3. Only the validated, sanitised observation is stored.
4. Overlays are drawn by code on the unmodified photo in the browser. No generative model ever edits a face.
5. The "store photo" capability is a disabled stub: `PHOTO_STORAGE_ENABLED=true` makes the app refuse to start. Enabling storage would need a new consent text, a new legal review, and new code.

## 5. Erasure and withdrawal

- The owner asked not to show a deletion code (D077). Admins delete a consultation by its id (`/admin/hapus`; the id is shown on the Leads page and in the CSV files): consultation, answers, analyses, result, outcome, and lead are deleted; the consent record is marked withdrawn and kept in minimal form for accountability **[LEGAL]**; the deletion is audited. A customer request can be matched by date, time, and store **[LEGAL]** (OPEN_ITEMS O28).
- Retention: `npm run purge` (dry run by default, `--apply` to execute) deletes consultations (with their leads) older than `RETENTION_MONTHS` (default 24) and consent evidence older than that plus `CONSENT_EVIDENCE_EXTRA_MONTHS`. With `PURGE_KEEP_AGGREGATES=true` it first keeps anonymised monthly counts per store, profile, concern, and basis. The owner schedules it (DEPLOY.md).

## 6. Security checklist (Phase 6)

| # | Control | Status | Where |
|---|---|---|---|
| 1 | No user accounts; the consultation is public by design (D067). Admin behind one `ADMIN_PASSWORD`, compared in constant time | Done, tested | `src/server/auth/admin.ts` |
| 2 | Admin cookie: stateless HMAC-signed token, httpOnly, SameSite=Strict, Secure on HTTPS, 8 hour expiry | Done, tested | `src/server/auth/admin.ts` |
| 3 | CSRF: Origin check plus custom header on every write | Done, tested | `src/server/http/route.ts`, integration tests |
| 4 | Admin enforcement on the server for every admin route; consultations addressed by unguessable UUIDv7 and created only with their consent record | Done, tested | `route()`, integration tests |
| 5 | Admin login limit per address; rate limits per address for writes, consultations, photos, emails, exports; per-consultation photo and email caps; daily AI and email caps; monthly AI budget stop; kill switch | Done, tested | `rateLimit.ts`, `services/photo.ts`, `services/email.ts` |
| 6 | Strict input validation (Zod, unknown fields refused), JSON and upload size limits, JPEG and PDF magic bytes, store and DA from fixed lists | Done, tested | `src/domain/api.ts`, analyze and email routes |
| 7 | Parameterised queries only (Drizzle and postgres.js tagged templates) | Done | services |
| 8 | Output encoding: React escaping; the only `dangerouslySetInnerHTML` renders our own static SVG files | Done | `Illustration.tsx` |
| 9 | CSP with per-request nonce and `strict-dynamic`, self only, `frame-ancestors 'none'`, `object-src 'none'`; verified no violations with the real MediaPipe runtime | Done, tested | `src/proxy.ts` |
| 10 | HSTS on HTTPS, `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, COOP and CORP same-origin | Done, tested | `next.config.ts`, `src/proxy.ts` |
| 11 | `Permissions-Policy`: camera for self only, everything else off; camera requested only after consent B at the photo step | Done | `next.config.ts`, `CaptureFlow.tsx` |
| 12 | Append-only audit log (privileges and trigger); consent evidence cannot be deleted or altered by the app | Done, tested | `db/migrations/0001_privileges.sql` |
| 13 | Two database roles; database not published outside the Docker network; app bound to 127.0.0.1 | Done | `db/init/01-roles.sh`, `docker-compose.yml` |
| 14 | Containers: non-root user, `no-new-privileges`, all capabilities dropped, memory and CPU limits, no package manager in the runtime image | Done, verified | `Dockerfile`, `docker-compose.yml` |
| 15 | Secrets only from environment; `.env` and keys gitignored; `.env.example` has empty placeholders | Done | `.gitignore`, `.env.example` |
| 16 | Logs: structured JSON, redaction list, no personal data; failed database queries are logged without their parameters | Done, tested | `src/server/logger.ts` |
| 17 | AI output sanitised (diagnosis, cause, and advice blocklist); the model never decides profile or products | Done, tested | `src/domain/blocklist.ts`, `src/server/ai/pipeline.ts` |
| 18 | Paid tier enforced: `AI_PROVIDER=gemini` refuses to start without `GEMINI_PAID_TIER_CONFIRMED=true` | Done | `src/server/env.ts` |
| 19 | Dependency audit in `npm run check` (`npm audit --omit=dev --audit-level=high`) | Done | `package.json` |
| 20 | CSV export neutralises spreadsheet formulas | Done, tested | `src/domain/csv.ts` |
| 21 | Inactivity wipe of customer state; nothing stored on the device (online only) | Done, tested | `useInactivity.ts`, `AppShell.tsx` |
| 22 | Backups daily, restore script, restore drill documented | Done | `docker/ops`, DEPLOY.md |

## 7. Items for Legal review **[LEGAL]**

1. Final consent text A and B, privacy notice (`/privasi`), and the disclaimer wording.
2. DPIA before the pilot (biometric and health-related data, cross-border processing by Google).
3. Controller roles between PT Regenesis Indonesia and URIAGE; contact channel.
4. Retention: 24 months for consultation data; consent evidence for 12 months more.
5. Adult-only threshold (18).
6. The erasure process without a deletion code (O28) and the email consent wording and provider terms (O29).
7. DA free-text notes: confirm the instruction "no personal data" is sufficient or remove the field.
8. Customer leads (D115, D116): the wording of the contact and marketing consent, the retention of leads (24 months with the consultation), who may export them, and how a customer withdraws the marketing consent.
