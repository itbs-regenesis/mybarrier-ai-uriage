# API (event edition)

All endpoints are JSON under `/api`, versionless. Errors have one shape: `{"error": {"code": "STABLE_CODE", "message": "..."}}`; the client maps codes to Indonesian text (`src/copy/id.ts` `errors`).

Rules for every call (enforced by `route()` in `src/server/http/route.ts`):

- **No login for the consultation** (DECISIONS.md D067). A consultation is addressed by its UUIDv7, known only to the device that created it, and every consultation is created together with its consent record.
- **Admin** routes need the `sb_admin` cookie from `POST /api/admin/login` (single `ADMIN_PASSWORD`, D068); otherwise `401 UNAUTHENTICATED`.
- **Writes** (POST, PUT, PATCH, DELETE) need `Origin` equal to `APP_URL` and the header `X-Requested-With: skinbarrier`, otherwise `403 CSRF`.
- **Validation**: strict schemas; unknown fields, wrong types, or out-of-range values give `400 VALIDATION`. JSON bodies are limited to 64 KB.
- **Rate limits** per client address (hashed): 600 requests and 240 writes per minute; 200 new consultations per hour; 60 photo analyses per minute; 60 emails per hour; 10 admin logins per 15 minutes; 30 CSV exports per hour. Exceeded: `429 RATE_LIMITED`. Hard caps: 6 photo analyses and 3 emails per consultation, `AI_DAILY_CALL_CAP`, `AI_MONTHLY_BUDGET_USD`, `EMAIL_DAILY_CAP`.

## Public

| Method and path | Body | Response |
|---|---|---|
| `GET /api/health` | | `{status: "ok", db: "ok", ms}` or `503` |
| `GET /api/products` | | `{products: [...]}` active products |
| `GET /api/ai/status` | | `{available}`: kill switch, daily cap, and monthly budget combined |
| `POST /api/consultations` | `{id?: uuid, ageRange: "18-24"\|"25-34"\|"35-44"\|"45-54"\|"55+", consent: {consentVersionId, a: true, b: true}}` | `{id, created}`. Creates the consultation and the consent record together; idempotent by `id`. Both consents must be `true`; `under18` is refused |
| `PUT /api/consultations/:id/answers` | `{answers: [6 option indexes 0..3], safetyPositive?: boolean\|null}` | `{ok}`. Replaces the answer set |
| `POST /api/consultations/:id/photos/analyze` | multipart: `image` (JPEG, at most 3 MB), `angle` (`front`\|`left`\|`right`), `clientQualityPassed` (`true`\|`false`) | `{analysisId, angle, observation, usable}`. `415 UNSUPPORTED_MEDIA` (type or magic bytes), `413 PAYLOAD_TOO_LARGE`, `429 PHOTO_LIMIT`, `503 AI_UNAVAILABLE`, `502 AI_FAILED`. The image is held in memory for one AI call and never stored |
| `POST /api/consultations/:id/result` | `{}` | `{result}`. Computed on the server from stored answers and analyses. `409 CONFLICT` when answers are incomplete |
| `POST /api/consultations/:id/outcome` | header `Idempotency-Key` (8 to 80 characters); `{storeName, daName, purchase, skuCount 0..50, basketIdr 0..100000000, reward, notes (at most 500)}` | `{ok, replayed}`. `storeName` must be one of the 34 Guardian stores and `daName` one of the 5 DAs in `src/domain/event.ts`; `reward` one of `REWARD_OPTIONS`. Without purchase, SKU count and basket must be 0. Same key again: `replayed: true`; another key for the same consultation: `409` |
| `POST /api/consultations/:id/email` | multipart: `email`, `consent` (`true`), `pdf` (application/pdf, at most 15 MB) | `{ok}`. Sends the analysis PDF through `EMAIL_PROVIDER`. `404` without a result, `415` when the file is not a PDF, `429 EMAIL_LIMIT` (3 per consultation), `503 EMAIL_UNAVAILABLE` (daily cap), `502 EMAIL_FAILED`. Neither the address nor the PDF is stored or logged |
| `POST /api/consultations/offline-sync` | `{id, startedAt, finishedAt, ageRange, consent, answers, safetyPositive?}` | `{id, created}`. Questionnaire-only consultation finished offline; the server recomputes the result. Idempotent |

`observation` follows `src/domain/observation.ts`: `photo_quality {usable, issues[], confidence}`, `regions[8] {region, visible, observations[{type, severity 0..3, confidence}], note_id}`, `overall {summary_id, confidence}`. Text fields are already sanitised (diagnostic and advice blocklist).

`result` (`ResultPayload` in `src/domain/result.ts`): `scoringVersion, questionnaireScore, questionnaireProfile, concern, photo (signal), finalProfile, basis, raisedByPhoto, recommendation {keys, variant, baseVariant}, routine {morning, evening, followUpWeeks, keepShort}, safetyPositive, doctorSuggested`.

## Admin

| Method and path | Body or query | Response |
|---|---|---|
| `POST /api/admin/login` | `{password}` | `{ok}` and the `sb_admin` cookie (httpOnly, SameSite=Strict, Secure over HTTPS, 8 hours). `404` when `ADMIN_PASSWORD` is empty |
| `POST /api/admin/logout` | `{}` | `{ok}`, cookie cleared |
| `GET /api/admin/outcomes` | `from, to` (YYYY-MM-DD, Asia/Jakarta, inclusive), `store`, `da`, `profile`, `page` | `{rows, total, page, pages}` (25 per page; consultations with a result, outcome fields when recorded) |
| `GET /api/admin/summary` | same filters | counts per profile, consultations, outcomes, purchases, conversion rate, average basket and SKU count (purchases only), photo share, per store, per DA |
| `GET /api/admin/export.csv` | same filters | UTF-8 CSV with BOM, CRLF, columns `consultation_id, timestamp, store, da, age_range, profile, basis, score, concern, purchase, sku_count, basket_idr, reward, notes`; formulas neutralised; audited |
| `GET /api/admin/ai-usage` | | per day (30 days): calls, tokens, estimated cost, error rate, average latency; per model; month to date; availability |
| `GET /api/admin/settings`, `POST /api/admin/settings` | `{aiEnabled?, aiDailyCallCap?, aiMonthlyBudgetUsd?}` | the settings; caps can only tighten the env values; audited |
| `GET /api/admin/products`, `PATCH /api/admin/products/:key` | `{active?, description?}` | list including inactive; update (audited) |
| `DELETE /api/admin/consultations/:id` | | `{deleted, id}`: erasure (cascade) and consent marked withdrawn; audited |
| `GET /api/admin/audit` | | latest 200 audit entries (actor `admin`, `public`, or `system`) |
