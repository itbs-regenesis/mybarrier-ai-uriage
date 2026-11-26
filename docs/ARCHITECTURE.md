# Architecture

## 1. Shape

One Next.js 16 service (App Router, standalone Node server) in front of one PostgreSQL 18 database, in Docker on the shared Regenesis server next to Tractivity, with its own database container, volume, port (127.0.0.1:3100), and backups.

```
Tablet or phone browser (PWA)
  consent gate -> age -> questionnaire -> [camera + MediaPipe quality gate -> 1024 px JPEG, EXIF stripped]
  IndexedDB outbox (offline consultations, outcomes)      service worker (shell, illustrations, MediaPipe)
        | HTTPS (Caddy or Cloudflare Tunnel)
        v
Next.js server
  src/proxy.ts: per-request CSP nonce, HSTS          route() wrapper: rate limit, CSRF, session, role, store, Zod
  services (transaction + audit) ---------------------> PostgreSQL 18 (app role: data only; migrator role: DDL)
  SkinVisionProvider: mock | gemini ------------------> Gemini API, paid tier (image held in memory for one call)
        ^
  src/domain (pure): scoring, photo signal, fusion, recommendation, routine, findings, regions, quality, blocklist
```

## 2. Layers

| Folder | Role | Rule |
|---|---|---|
| `src/domain` | Pure business logic and schemas | No I/O, no framework imports; unit tested; shared by server and client |
| `src/server` | Env, database, auth, HTTP wrapper, services, AI providers | Services own transactions and write audit records |
| `src/app/api` | Thin route handlers | Declared with `route()`; no business logic |
| `src/app/*` pages | Server components that load data and render client components | Role checks on the server; hiding is only courtesy |
| `src/components` | UI | All text from `src/copy/id.ts` |
| `src/lib` | Browser helpers | API client, outbox, MediaPipe loader, capture, overlay |

## 3. Consultation flow and data

1. **Welcome**, then **consent** (A required, B optional). Nothing is stored and no camera is requested yet. Decline ends the session with nothing stored.
2. **Age range**. Under 18 ends the session with nothing stored. Otherwise the client generates a UUIDv7 and calls `POST /api/consultations` with the consent payload: the consultation row and the consent evidence row are created in one transaction. This is the only way a consultation comes into existence.
3. **Six questions** (auto-advance). The full answer set is saved with `PUT /answers`.
4. **Photo (optional)**. Consent B is required (given at step 1 or here, `POST /consent-b`). The camera is requested only now. For each angle, MediaPipe checks run live on the device; the capture is redrawn on a canvas, downscaled to at most 1024 px, and re-encoded as JPEG 0.85 (drops EXIF and location). Each angle is sent to `POST /photos/analyze`; all angles run in parallel under a 25 second client limit.
5. **Result**: `POST /result` computes the authoritative result on the server from stored answers and analyses, stores it with `scoring_version`, and returns a fresh deletion code (only its keyed hash is stored).
6. **Outcome**: `POST /outcome` with an `Idempotency-Key`.

If the network fails at any point, the flow finishes as questionnaire-only: the same domain code computes the result on the device, the deletion code is generated on the device, and the bundle waits in the IndexedDB outbox. On reconnect it is sent to `POST /api/consultations/offline-sync`, where the server recomputes and stores the result (idempotent by consultation id). Outcomes queue the same way, in order after their consultation.

"Konsultasi Baru" and the inactivity timeout (90 seconds on consent and result screens, twice that elsewhere) reset all customer state, revoke object URLs, and unmount the canvases and the camera.

## 4. Scoring and fusion (version 2.0.0)

`src/domain/config.ts` holds every threshold and the version string stored with each result.

- **Questionnaire** (exact prototype rules): five scored questions, 0 to 3 each. Total 0 to 4 A. Stable, 5 to 9 B. Stressed, 10 to 15 C. Fragile. Question six selects the concern (barrier, blemish, darkspot, dry). A property test compares all 4,096 answer combinations with a verbatim port of the prototype.
- **Photo signal** (`photoSignal.ts`): the photo is used only when the front photo passed the client quality gate, the model marked it usable, and both its quality confidence and overall confidence are at least 0.6. Side views add evidence only when they pass the same checks. Only confident (at least 0.6) observations of barrier-related types (redness, flaking, dryness_texture) count; per region and type the strongest one is kept.
- **Raise rule**: raise by one level when at least two regions reach severity 2 ("Sedang"), or any region reaches severity 3 ("Tinggi"). Fragile stays Fragile. The photo never lowers a profile.
- **Basis**: `questionnaire` when the photo is unused, `questionnaire_and_photo` otherwise. The comparison table on the result shows questionnaire, photo, and final side by side.
- **Prototype photo finding**: the prototype's single label (flakes, redness, none, unclear) is derived from the observations (severity at least 2; higher severity wins, then larger sum, then redness) and drives the prototype's photo override of the product list, exactly as the prototype did (DECISIONS.md D027 to D030).
- **Doctor notice**: shown for a positive safety answer (feature flag) or a Fragile result with redness or flaking at severity 3.

## 5. Recommendation

`recommend(profile, concern, context)` reproduces the prototype's mapping and photo override exactly; `onlyActive` drops inactive products (never substitutes); `buildRoutine` lays the products out as morning and evening steps (a generic "gentle cleanser" step when no cleanser is recommended; intensive repair care moves to the evening when a day moisturizer exists; no sun step because the prototype map has no sun product). Follow-up re-check in 2 to 4 weeks.

## 6. Photo pipeline and overlays

- **Quality gate** (`src/domain/quality.ts`, thresholds in one object): exactly one face, face area 8 to 65 percent of the frame, centred (front), mean luma 70 to 205 on the face, Laplacian variance at least 40, yaw within plus or minus 10 degrees (front) or 22 to 48 degrees toward the requested side, roll within 12 degrees, colour cast ratios, and a heavy-filter heuristic (very low pixel noise). Yaw and roll come from 3D landmarks (face edges 234 and 454, eye corners 33 and 263) and were verified against the canonical model rotated by known angles.
- **Regions** (`src/domain/regions.ts`): eight polygons as MediaPipe landmark indices, derived from the canonical face model by `scripts/derive-regions.ts` and checked by tests and by renders at 0 and plus or minus 35 degrees (`docs/images/regions-*.png`). Side views draw only the near cheek and under-eye region (they keep more than 55 percent of their frontal area at 35 degrees; the far cheek does not).
- **Overlay** (`src/lib/overlay.ts`): a canvas over the unmodified photo draws region polygons tinted by severity, dashed outlines for examined regions without findings, thin leader lines, and numbered callouts placed in the side margins without overlap. The same number appears on every angle that shows the finding and in the Key Findings list. A toggle hides the layer.
- **PNG export**: DOM-to-image on the client (`html-to-image`), no server round trip and no upload; a print stylesheet is the fallback.

## 7. AI provider layer

- `SkinVisionProvider.analyze(input)` returns raw text and token usage. `MockProvider` is deterministic (angle plus image hash) and covers clear, mild, severe, unusable, low confidence, invalid JSON, timeout, and transient error. `GeminiProvider` calls `models.generateContent` (official `@google/genai`) with the versioned system prompt, `responseMimeType: application/json`, `responseJsonSchema` generated from the Zod schema, global `mediaResolution`, a thinking level, an abort signal, and no temperature for Gemini 3 and later.
- `runAnalysis` validates the JSON with Zod, completes missing regions as not visible, drops contradictory entries, applies the diagnostic and advice blocklist (replacing offending notes with neutral text), retries once on invalid JSON or a transient error, never retries an unusable photo, and stops at a hard deadline.
- Every attempt is written to `ai_usage` (provider, model, prompt version, tokens including thinking, latency, status, estimated cost from configured prices). Guards: per-consultation attempt cap (6), daily call cap, monthly budget soft stop, and the admin kill switch; `GET /api/ai/status` tells the client whether to offer photo analysis.

## 8. Security

- Sessions: random token in an httpOnly SameSite=Lax cookie (Secure and `__Host-` prefix over HTTPS); only its SHA-256 is stored. Passwords: argon2id (19 MiB, 2 iterations). Login lockout per username (5 per 15 minutes) and per client address (20 per 15 minutes).
- CSRF: writes need `Origin` equal to `APP_URL` and the `X-Requested-With: skinbarrier` header.
- Every request: rate limit per client address (hashed with a daily salt, from the one header the configured proxy writes). Writes: per-session limit. Photo analysis: per-session limit plus the per-consultation cap.
- Validation: strict Zod schemas (unknown fields refused), JSON body limit 64 KB, photo limit 3 MB, JPEG magic bytes.
- Headers: CSP with nonce and `strict-dynamic` (self only; `wasm-unsafe-eval` for MediaPipe), HSTS on HTTPS, `X-Frame-Options: DENY`, `frame-ancestors 'none'`, `nosniff`, `Referrer-Policy: no-referrer`, `Permissions-Policy: camera=(self)` and everything else off.
- Database: the app role cannot change the audit log (privileges and trigger), cannot delete consent evidence, and can update only the consent B and withdrawal columns.
- Audit log: logins and failures, logout, admin changes (users, stores, products, settings), exports, deletions, purges.

## 9. Offline

A hand-written service worker (`public/sw.js`) precaches assets and illustrations, caches Next static chunks and the MediaPipe runtime on first use, keeps network-first copies of `/toko` and `/konsultasi`, and never caches API calls. The outbox retries on reconnect, on tab focus, and every 15 seconds; a network error or 5xx keeps the item; a 4xx other than 409 marks it failed and visible.

## 10. Future extension: QR self-scan (not built, OPEN_ITEMS O16)

The consultation API takes the acting principal from the session and the store from the session. A later `customer_session_tokens` table (single use, about 15 minutes, bound to store and DA, created by the DA and shown as a QR code) can authorise a customer-driven session on the customer's phone with a reduced role that may call only `POST /api/consultations`, `PUT /answers`, `POST /consent-b`, `POST /photos/analyze`, and `POST /result` for the consultation it created. The consultation, consent, scoring, and result code need no change; the outcome stays DA-only.
