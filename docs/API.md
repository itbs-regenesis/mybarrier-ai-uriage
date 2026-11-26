# API

All endpoints are JSON under `/api`, versionless. Errors have one shape: `{"error": {"code": "STABLE_CODE", "message": "..."}}`; the client maps codes to Indonesian text (`src/copy/id.ts` `errors`).

Rules for every call (enforced by `route()` in `src/server/http/route.ts`):

- **Writes** (POST, PUT, PATCH, DELETE) need `Origin` equal to `APP_URL` and the header `X-Requested-With: skinbarrier`, otherwise `403 CSRF`.
- **Session**: the `sb_session` cookie (`__Host-sb_session` over HTTPS) from `POST /api/auth/login`. Missing or expired: `401 UNAUTHENTICATED`. Wrong role: `403 FORBIDDEN`.
- **Validation**: strict schemas; unknown fields, wrong types, or out-of-range values give `400 VALIDATION`. JSON bodies are limited to 64 KB.
- **Rate limits**: per client address 600 per minute; per session 120 writes per minute; photo analysis 12 per minute per session; login 5 failures per username and 20 per address per 15 minutes; CSV export 20 per hour. Exceeded: `429 RATE_LIMITED`.
- **Ownership**: a DA acts only on consultations they created; another DA's consultation answers `404 NOT_FOUND`.

Roles: `da` (Dermo Advisor), `admin` (can also run consultations).

## Authentication and session

| Method and path | Access | Body | Response |
|---|---|---|---|
| `POST /api/auth/login` | public | `{username, password}` | `{role, storeId}` and the session cookie. `401 INVALID_CREDENTIALS`, `429 RATE_LIMITED` |
| `POST /api/auth/logout` | session | `{}` | `{ok: true}`, cookie cleared |
| `GET /api/me` | session | | `{id, username, displayName, role, store: {id, name} or null}` |
| `POST /api/me/store` | session | `{storeId}` | `{ok}`; `403` when the store is not assigned (admins may use any active store) |
| `GET /api/stores` | session | | `{stores: [{id, name, city}]}` the user may work in |
| `GET /api/products` | session | | `{products: [...]}` active products |
| `GET /api/ai/status` | session | | `{available}`: kill switch, daily cap, and monthly budget combined |
| `GET /api/health` | public | | `{status: "ok", db: "ok", ms}` or `503` |

## Consultation

| Method and path | Access | Body | Response |
|---|---|---|---|
| `POST /api/consultations` | da, admin; store chosen | `{id?: uuid, ageRange: "18-24"\|"25-34"\|"35-44"\|"45-54"\|"55+", consent: {consentVersionId, a: true, b: boolean}}` | `{id, created}`. Creates the consultation and the consent record together; idempotent by `id`. `a` must be `true`; `under18` is refused. `409 STORE_REQUIRED` without a store |
| `POST /api/consultations/:id/consent-b` | owner | `{consentVersionId, b: true}` | `{ok}`. Consent B given at the photo step |
| `PUT /api/consultations/:id/answers` | owner | `{answers: [6 option indexes 0..3], safetyPositive?: boolean\|null}` | `{ok}`. Replaces the answer set |
| `POST /api/consultations/:id/photos/analyze` | owner | multipart: `image` (JPEG, at most 3 MB), `angle` (`front`\|`left`\|`right`), `clientQualityPassed` (`true`\|`false`) | `{analysisId, angle, observation, usable}`. `403 PHOTO_CONSENT_REQUIRED`, `415 UNSUPPORTED_MEDIA` (type or magic bytes), `413 PAYLOAD_TOO_LARGE`, `429 PHOTO_LIMIT` (6 per consultation), `503 AI_UNAVAILABLE`, `502 AI_FAILED` |
| `POST /api/consultations/:id/result` | owner | `{}` | `{result, deletionCode}`. Computed on the server from stored data; a new deletion code each call (only its hash is stored). `409 CONFLICT` when answers are incomplete |
| `POST /api/consultations/:id/outcome` | owner; header `Idempotency-Key` (8 to 80 characters) | `{purchase, skuCount 0..50, basketIdr 0..100000000, reward, notes (at most 500)}` | `{ok, replayed}`. Same key again: `replayed: true`. Another key for the same consultation: `409`. Without purchase, SKU count and basket must be 0. `reward` must be one of `REWARD_OPTIONS` |
| `POST /api/consultations/offline-sync` | da, admin; store chosen | `{id, startedAt, finishedAt, ageRange, consent, answers, safetyPositive?, deletionCode}` | `{id, created}`. Questionnaire-only consultation finished offline; the server recomputes the result. Idempotent |

`observation` follows the schema in `src/domain/observation.ts` (prompt section 8.3): `photo_quality {usable, issues[], confidence}`, `regions[8] {region, visible, observations[{type, severity 0..3, confidence}], note_id}`, `overall {summary_id, confidence}`. Text fields are already sanitised (diagnostic and advice blocklist).

`result` (`ResultPayload` in `src/domain/result.ts`): `scoringVersion, questionnaireScore, questionnaireProfile, concern, photo (signal), finalProfile, basis, raisedByPhoto, recommendation {keys, variant, baseVariant}, routine {morning, evening, followUpWeeks, keepShort}, safetyPositive, doctorSuggested`.

## Admin

| Method and path | Body or query | Response |
|---|---|---|
| `GET /api/admin/outcomes` | `from, to` (YYYY-MM-DD, Asia/Jakarta, inclusive), `storeId, daId, profile, page` | `{rows, total, page, pages}` (25 per page; consultations with a result, outcome fields when recorded) |
| `GET /api/admin/summary` | same filters | counts per profile, consultations, outcomes, purchases, conversion rate, average basket and SKU count (purchases only), photo share, per store, per DA |
| `GET /api/admin/export.csv` | same filters | UTF-8 CSV with BOM, CRLF, columns `consultation_id, timestamp, store, da, age_range, profile, basis, score, concern, purchase, sku_count, basket_idr, reward, notes`; formulas neutralised; audited |
| `GET /api/admin/ai-usage` | | per day (30 days): calls, tokens, estimated cost, error rate, average latency; per model; month to date; availability |
| `GET /api/admin/settings`, `POST /api/admin/settings` | `{aiEnabled?, aiDailyCallCap?, aiMonthlyBudgetUsd?}` | the settings; caps can only tighten the env values; audited |
| `GET /api/admin/users`, `POST /api/admin/users` | `{username, displayName, role, password (at least 10), storeIds[]}` | list; create (audited) |
| `PATCH /api/admin/users/:id` | `{displayName?, role?, active?, password?, storeIds?}` | `{ok}`; an admin cannot deactivate or demote themself; audited |
| `GET /api/admin/stores`, `POST /api/admin/stores`, `PATCH /api/admin/stores/:id` | `{name, guardianName, city, active}` | list; create or update (audited) |
| `GET /api/admin/products`, `PATCH /api/admin/products/:key` | `{active?, description?}` | list including inactive; update (audited) |
| `DELETE /api/admin/consultations/:id` | | `{deleted, id}`: erasure by consultation id |
| `POST /api/admin/consultations/by-code` | `{code}` (spaces, hyphens, lower case, O for 0, I or L for 1 accepted) | `{deleted, id}`: erasure by the customer's deletion code |
| `GET /api/admin/audit` | | latest 200 audit entries |

Erasure removes the consultation, answers, photo analyses, result, and outcome (cascade), marks the consent record withdrawn (kept in minimal form), and writes `consultation.delete` to the audit log.
