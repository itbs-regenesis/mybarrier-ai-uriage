# Privacy and security

Context: Indonesian Personal Data Protection Law (UU PDP No. 27 of 2022). Facial images are biometric data and health-related data is specific personal data; processing needs explicit, informed, specific, unambiguous, and evidenced consent. This document describes the mechanics as built. **It is not legal advice**: items marked **[LEGAL]** need review by Legal before the pilot, and a DPIA is advisable.

## 1. Roles

- Controller: PT Regenesis Indonesia (contact from `PRIVACY_CONTACT`), in cooperation with URIAGE. **[LEGAL]** Confirm whether URIAGE is a joint controller or a recipient of aggregated reports only.
- Processor for photo analysis: Google (Gemini API, Paid Services, Data Processing Addendum). Paid-tier prompts and responses are not used to improve Google products; they are logged for a limited period for abuse detection and may be stored transiently or cached in any country where Google operates (Gemini API Additional Terms, read 2026-11-26). **[LEGAL]** Cross-border transfer basis and DPA acceptance.
- Hosting: the Regenesis server (self-hosted Docker).

## 2. Data inventory

| Data | Where | Retention | Notes |
|---|---|---|---|
| Age range | `consultations.age_range` | 24 months (configurable) | Ranges only; under 18 is never stored |
| Questionnaire answers and safety answer (if enabled) | `answers` | 24 months | Option indexes and scores |
| Structured photo observations | `photo_analyses.observation` | 24 months | Region, type, severity, confidence, short descriptive Indonesian notes. No image, no landmarks |
| Result (scores, profile, basis, recommended SKUs) | `results` | 24 months | With `scoring_version` |
| Outcome (purchase, SKU count, basket, reward, notes) | `outcomes` | 24 months | Notes are DA free text; the form asks for no personal data |
| Consent evidence | `consent_records` | data retention plus 12 months (`CONSENT_EVIDENCE_EXTRA_MONTHS`) **[LEGAL]** | Consent version, A and B, timestamps, store, DA, keyed hash of the user agent; kept in minimal form after erasure |
| Deletion code | `consultations.deletion_code_hash` | with the consultation | HMAC-SHA256 keyed by `APP_SECRET`; the code itself is never stored |
| AI usage ledger | `ai_usage` | not purged (cost accounting) | Tokens, latency, status, cost; no content, no image |
| Audit log | `audit_log` | append only | Actions on users, stores, products, settings, exports, deletions; failed logins store a 12-character hash prefix of the attempted username only |
| DA and admin accounts | `users`, `sessions` | while active | Employee data, not customer data; session token stored as SHA-256 |
| Client address | memory only | daily rotating salt | Keyed hash for rate limiting; never written anywhere |

**Never collected**: customer name, phone, email, address, date of birth, raw IP address, face photo (stored), face landmarks (stored).

**On the device** (store tablet): during a consultation, photos and landmarks live in browser memory only and are discarded by "Konsultasi Baru", the inactivity timeout, or closing the page. When offline, a questionnaire-only consultation bundle (age range, answers, consent flags, deletion code) and the outcome wait in IndexedDB until synced, then are deleted. The service worker never caches API responses.

## 3. Consent mechanics

- Consent is the first data step. No camera permission, no answer, and no database row before consent A.
- Two separate unticked checkboxes. A (questionnaire and profile, plus aggregated service analysis) is required to continue. B (photo capture, transfer to Google, possible processing outside Indonesia, no storage of photos, storage of structured results only) is optional and can be given later at the photo step.
- Buttons: "Saya Setuju dan Lanjutkan" (enabled only with A), "Lanjut Tanpa Foto" (A only), "Tidak Setuju" (ends the session, nothing stored).
- The full consent text is versioned in `consent_versions` with its SHA-256. The seed refuses to run if the text in `src/copy/id.ts` changed without a new version string.
- The shipped text is **DRAFT v0.1** **[LEGAL]**. While `CONSENT_APPROVED=false`, DAs and admins see a "DRAFT, belum disetujui Legal" banner (not on customer screens). The pilot must not start before approval (DEPLOY.md).
- Age gate: "Di bawah 18 tahun" ends the flow before any data is sent. **[LEGAL]** Confirm 18 as the threshold.

## 4. Photo handling

1. Captured on the device, redrawn on a canvas, downscaled to at most 1024 px, re-encoded as JPEG 0.85 (this drops EXIF and location metadata).
2. Sent to `POST /photos/analyze`; the server checks consent B, type, magic bytes, size, attempt caps, and AI availability; the image stays in process memory for one call to the provider and is released. It is never written to disk, logs (redaction list plus the rule not to log it), or the database.
3. Only the validated, sanitised observation is stored.
4. Overlays are drawn by code on the unmodified photo in the browser. No generative model ever edits a face.
5. The "store photo" capability is a disabled stub: `PHOTO_STORAGE_ENABLED=true` makes the app refuse to start. Enabling storage would need a new consent text, a new legal review, and new code.

## 5. Erasure and withdrawal

- Every result shows an 8-character deletion code (unambiguous alphabet). Admins delete by code or by consultation id (`/admin/hapus`): consultation, answers, analyses, result, and outcome are deleted; the consent record is marked withdrawn and kept in minimal form for accountability **[LEGAL]**; the deletion is audited.
- Retention: `npm run purge` (dry run by default, `--apply` to execute) deletes consultations older than `RETENTION_MONTHS` (default 24) and consent evidence older than that plus `CONSENT_EVIDENCE_EXTRA_MONTHS`. With `PURGE_KEEP_AGGREGATES=true` it first keeps anonymised monthly counts per store, profile, concern, and basis. The owner schedules it (DEPLOY.md).
- Customer requests to access or correct data: the only link between a customer and a record is the deletion code. **[LEGAL]** Define the process and response time.

## 6. Security checklist (Phase 6)

| # | Control | Status | Where |
|---|---|---|---|
| 1 | Passwords hashed with argon2id (19 MiB, t=2), minimum 10 characters | Done | `src/server/auth/passwords.ts` |
| 2 | Session cookie httpOnly, SameSite=Lax, Secure and `__Host-` prefix on HTTPS; token stored as SHA-256; 12 hour expiry | Done | `src/server/auth/sessions.ts` |
| 3 | CSRF: Origin check plus custom header on every write | Done, tested | `src/server/http/route.ts`, integration tests |
| 4 | Role enforcement on the server for every route; DA ownership of consultations | Done, tested | `route()`, `loadOwned()`, integration tests |
| 5 | Login lockout per username and per address; rate limits per address, per session, per photo; daily AI cap; monthly budget stop; kill switch | Done, tested | `rateLimit.ts`, `services/photo.ts` |
| 6 | Strict input validation (Zod, unknown fields refused), JSON and upload size limits, JPEG magic bytes | Done, tested | `src/domain/api.ts`, analyze route |
| 7 | Parameterised queries only (Drizzle and postgres.js tagged templates) | Done | services |
| 8 | Output encoding: React escaping; the only `dangerouslySetInnerHTML` renders our own static SVG files | Done | `Illustration.tsx` |
| 9 | CSP with per-request nonce and `strict-dynamic`, self only, `frame-ancestors 'none'`, `object-src 'none'`; verified no violations with the real MediaPipe runtime | Done, tested | `src/proxy.ts` |
| 10 | HSTS on HTTPS, `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, COOP and CORP same-origin | Done, tested | `next.config.ts`, `src/proxy.ts` |
| 11 | `Permissions-Policy`: camera for self only, everything else off; camera requested only after consent B at the photo step | Done | `next.config.ts`, `CaptureFlow.tsx` |
| 12 | Append-only audit log (privileges and trigger); consent evidence cannot be deleted or altered by the app | Done, tested | `db/migrations/0001_privileges.sql` |
| 13 | Two database roles; database not published outside the Docker network; app bound to 127.0.0.1 | Done | `db/init/01-roles.sh`, `docker-compose.yml` |
| 14 | Containers: non-root user, `no-new-privileges`, all capabilities dropped, memory and CPU limits, no package manager in the runtime image | Done, verified | `Dockerfile`, `docker-compose.yml` |
| 15 | Secrets only from environment; `.env` and keys gitignored; `.env.example` has empty placeholders | Done | `.gitignore`, `.env.example` |
| 16 | Logs: structured JSON, redaction list, no personal data | Done | `src/server/logger.ts` |
| 17 | AI output sanitised (diagnosis, cause, and advice blocklist); the model never decides profile or products | Done, tested | `src/domain/blocklist.ts`, `src/server/ai/pipeline.ts` |
| 18 | Paid tier enforced: `AI_PROVIDER=gemini` refuses to start without `GEMINI_PAID_TIER_CONFIRMED=true` | Done | `src/server/env.ts` |
| 19 | Dependency audit in `npm run check` (`npm audit --omit=dev --audit-level=high`) | Done | `package.json` |
| 20 | CSV export neutralises spreadsheet formulas | Done, tested | `src/domain/csv.ts` |
| 21 | Inactivity wipe of customer state; no customer data in the service worker cache | Done, tested | `useInactivity.ts`, `public/sw.js` |
| 22 | Backups daily, restore script, restore drill documented | Done | `docker/ops`, DEPLOY.md |

## 7. Items for Legal review **[LEGAL]**

1. Final consent text A and B, privacy notice (`/privasi`), and the disclaimer wording.
2. DPIA before the pilot (biometric and health-related data, cross-border processing by Google).
3. Controller roles between PT Regenesis Indonesia and URIAGE; contact channel.
4. Retention: 24 months for consultation data; consent evidence for 12 months more.
5. Adult-only threshold (18).
6. The erasure process for customers who lose their deletion code.
7. DA free-text notes: confirm the instruction "no personal data" is sufficient or remove the field.
