# Architecture

## 1. Shape

One Next.js 16 service (App Router, standalone Node server) in front of one PostgreSQL 18 database, in Docker on the shared Regenesis server next to Tractivity, with its own database container, volume, port (127.0.0.1:3100), and backups.

```
Tablet or phone browser (PWA)
  consent gate -> age -> questionnaire -> [camera + MediaPipe quality gate -> 1024 px JPEG, EXIF stripped]
  online only (D081): no outbox, no service worker cache; a lost connection stops on a retry screen
        | HTTPS (Caddy or Cloudflare Tunnel)
        v
Next.js server (no login; admin behind ADMIN_PASSWORD)
  src/proxy.ts: per-request CSP nonce, HSTS          route() wrapper: rate limit, CSRF, admin check, Zod
  services (transaction + audit) ---------------------> PostgreSQL 18 (app role: data only; migrator role: DDL)
  SkinVisionProvider: mock | gemini ------------------> Gemini API, paid tier (image held in memory for one call)
  EmailProvider: mock | resend | smtp ----------------> customer's inbox (PDF made in the browser, never stored)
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
| `src/lib` | Browser helpers | API client, MediaPipe loader, capture, overlay, PDF, UI effects |

## 3. Consultation flow and data (event edition)

1. **Welcome** at `/` (no login), then **consent**: A and B are both required (the photo step is mandatory). Nothing is stored and no camera is requested yet. Decline ends the session with nothing stored.
2. **Age range**. Under 18 ends the session with nothing stored. Otherwise the client generates a UUIDv7 and calls `POST /api/consultations` with the consent payload: the consultation row and the consent evidence row are created in one transaction.
3. **Six questions** (auto-advance). The answer set is saved with `PUT /answers`.
4. **Three photos**, straight after the questions: front, left, right, one full screen. MediaPipe checks run live on the device on the same 3:4 crop the preview shows. The shutter freezes the frame at once; the frozen still is processed (unmirrored JPEG, at most 1024 px, EXIF dropped) and sent to `POST /photos/analyze`, all angles in parallel under a 25 second limit. If the camera cannot be used at all, a small fallback continues without photos; if the AI is unavailable (kill switch, caps), the server computes the questionnaire result.
5. **Result**: `POST /result` computes the authoritative result on the server from stored answers and analyses and stores it with `scoring_version`.
6. **Email (optional)**: the browser renders the result sections into an A4 PDF and posts it with the typed address and a specific consent to `POST /email`; the server forwards it through the email provider and stores neither.
7. **Outcome**: the DA picks the Guardian store and their name from fixed lists and posts `POST /outcome` with an `Idempotency-Key`.

The app is online only (D081). If a request fails, the flow stops on one screen ("Koneksi internet terputus" or "Sebentar, ada kendala") whose "Coba Lagi" repeats exactly the failed step (creating the consultation, saving the answers, or computing the result); the answers and photo analyses stay in memory meanwhile. A failed outcome save keeps the form filled for a retry. Nothing is queued on the device.

"Mulai Konsultasi Baru" and the inactivity timeout (90 seconds on consent and result screens, twice that elsewhere) reset all customer state, revoke object URLs, and unmount the canvases and the camera.

## 4. Scoring and fusion (version 2.0.0)

`src/domain/config.ts` holds every threshold and the version string stored with each result.

- **Questionnaire** (exact prototype rules): five scored questions, 0 to 3 each. Total 0 to 4 A. Stable, 5 to 9 B. Stressed, 10 to 15 C. Fragile. Question six selects the concern (barrier, blemish, darkspot, dry). A property test compares all 4,096 answer combinations with a verbatim port of the prototype.
- **Photo signal** (`photoSignal.ts`): the photo is used only when the front photo passed the client quality gate, the model marked it usable, and both its quality confidence and overall confidence are at least 0.6. Side views add evidence only when they pass the same checks. Only confident (at least 0.6) observations of barrier-related types (redness, flaking, dryness_texture) count; per region and type the strongest one is kept.
- **Raise rule**: raise by one level when at least two regions reach severity 2 ("Sedang"), or any region reaches severity 3 ("Tinggi"). Fragile stays Fragile. The photo never lowers a profile.
- **Basis**: `questionnaire` when the photo is unused, `questionnaire_and_photo` otherwise. The comparison table on the result shows questionnaire, photo, and final side by side.
- **Prototype photo finding**: the prototype's single label (flakes, redness, none, unclear) is derived from the observations (severity at least 2; higher severity wins, then larger sum, then redness) and drives the prototype's photo override of the product list, exactly as the prototype did (DECISIONS.md D027 to D030).
- **Doctor notice**: shown for a positive safety answer (feature flag) or a Fragile result with redness or flaking at severity 3.

## 5. Recommendation

`recommend(profile, concern, context)` reproduces the prototype's mapping and photo override exactly; `onlyActive` drops inactive products (never substitutes); `buildRoutine` lays the products out as morning and evening steps (the cleanser step uses the concern's URIAGE cleanser when none is recommended, D091, or a generic "gentle cleanser" step when that product is inactive; intensive repair care moves to the evening when a day moisturizer exists; no sun step because the prototype map has no sun product). Follow-up re-check in 2 to 4 weeks.

## 6. Photo pipeline and overlays

- **Quality gate** (`src/domain/quality.ts`, thresholds in one object): exactly one face, face area 8 to 65 percent of the frame, centred (front), mean luma 70 to 205 on the face, Laplacian variance at least 40, yaw within plus or minus 10 degrees (front) or 22 to 48 degrees toward the requested side, roll within 12 degrees, colour cast ratios, and a heavy-filter heuristic (very low pixel noise). Yaw and roll come from 3D landmarks (face edges 234 and 454, eye corners 33 and 263) and were verified against the canonical model rotated by known angles.
- **Regions** (`src/domain/regions.ts`): eight polygons as MediaPipe landmark indices, derived from the canonical face model by `scripts/derive-regions.ts` and checked by tests and by renders at 0 and plus or minus 35 degrees (`docs/images/regions-*.png`). Side views draw only the near cheek and under-eye region (they keep more than 55 percent of their frontal area at 35 degrees; the far cheek does not).
- **Overlay** (`src/lib/overlay.ts`, D085): a canvas over the unmodified (mirrored) photo draws the assessed regions (wider forehead and cheeks) and, as evidence, a marker on every location the model reported for a finding: a ring with aim ticks for spots (blemish, dark spot) and a soft dashed area for patches (redness, dryness, flaking, shine, dullness). Locations are `[ymin, xmin, ymax, xmax]` boxes on a 0..1000 grid of the analysed photo, cleaned on the server (`src/domain/spots.ts`) and kept on the client only when their centre lies in the finding's region. Numbered badges and short labels never cross the centre line; the leader line points at the evidence. With the mock provider the result is labelled "Mode simulasi" and the markers are illustrative. A toggle hides the layer.
- **PDF for email**: each result section is rendered on the client (`html-to-image`) and laid out on A4 pages with `pdf-lib`; uploaded only when the customer asks for email.

## 7. AI provider layer

- `SkinVisionProvider.analyze(input)` returns raw text and token usage. `MockProvider` is deterministic per photo: the `auto` scenario simulates two to five varied findings seeded by the image (D085), and fixed scenarios cover clear, mild, severe, unusable, low confidence, invalid JSON, timeout, and transient error. `GeminiProvider` calls `models.generateContent` (official `@google/genai`) with the versioned system prompt (`prompts/skin_observation.v2.md`, which asks for location boxes), `responseMimeType: application/json`, `responseJsonSchema` generated from the Zod schema, `mediaResolution` (MEDIUM by default, needed for usable locations), a thinking level, an abort signal, and no temperature for Gemini 3 and later.
- `runAnalysis` validates the JSON with Zod, completes missing regions as not visible, drops contradictory entries, applies the diagnostic and advice blocklist (replacing offending notes with neutral text), retries once on invalid JSON or a transient error, never retries an unusable photo, and stops at a hard deadline.
- Every attempt is written to `ai_usage` (provider, model, prompt version, tokens including thinking, latency, status, estimated cost from configured prices). Guards: per-consultation attempt cap (6), daily call cap, monthly budget soft stop, and the admin kill switch; `GET /api/ai/status` tells the client whether to offer photo analysis.

## 8. Security

- No user accounts. Admin: one `ADMIN_PASSWORD` compared in constant time; a stateless HMAC-signed cookie (httpOnly, SameSite=Strict, Secure over HTTPS, 8 hours); 10 login attempts per address per 15 minutes.
- CSRF: writes need `Origin` equal to `APP_URL` and the `X-Requested-With: skinbarrier` header.
- Every request: rate limits per client address (hashed with a daily salt, from the one header the configured proxy writes) for all requests, writes, new consultations, photos, emails, and exports, plus per-consultation photo and email caps.
- Validation: strict Zod schemas (unknown fields refused), JSON body limit 64 KB, photo limit 3 MB, JPEG magic bytes.
- Headers: CSP with nonce and `strict-dynamic` (self only; `wasm-unsafe-eval` for MediaPipe), HSTS on HTTPS, `X-Frame-Options: DENY`, `frame-ancestors 'none'`, `nosniff`, `Referrer-Policy: no-referrer`, `Permissions-Policy: camera=(self)` and everything else off.
- Database: the app role cannot change the audit log (privileges and trigger), cannot delete consent evidence, and can update only the consent B and withdrawal columns.
- Audit log: admin logins and failures, settings and product changes, exports, deletions, emails sent (no address), purges.

## 9. Online only (D081)

There is no offline mode: every store has internet. `public/sw.js` is a retired worker that deletes the caches of the earlier offline edition and unregisters itself; the app shell also unregisters any worker, clears caches, and deletes the old IndexedDB outbox on load. A banner shows while the browser reports no connection.

## 10. Future extension: QR self-scan (not built, OPEN_ITEMS O16)

With no login, a customer's own phone could already open `/`; what is missing is a short-lived single-use token (shown by the DA as a QR code) so the event can tell DA-assisted and self-scan consultations apart and keep rate limits per token. The consultation, consent, scoring, and result code need no change; the outcome stays on the DA's tablet.
