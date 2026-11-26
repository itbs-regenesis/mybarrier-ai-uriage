# Evaluation

## 1. What is evaluated, and what already is

| Area | How | Status |
|---|---|---|
| Questionnaire scoring and recommendation | Property test against a verbatim port of the prototype: all 4,096 answer combinations, times 5 photo findings for the recommendation | Done, 100% identical |
| Fusion safety | Property test (2,000 random cases): never lowers, never raises more than one level, unused photo changes nothing | Done |
| Region polygons and head pose | Canonical face model at known yaw and roll: polygons anatomically placed, simple, visible on side views; yaw recovered within 1 degree from -40 to 40 | Done (synthetic). **Real-face alignment to be confirmed by the owner** on a few consenting colleagues (section 4) |
| Quality gate | Unit tests on synthetic frames; e2e on Chromium's fake camera with a skin-toned synthetic video | Done (synthetic). Thresholds to tune on real tablets |
| AI provider | Contract tests with fabricated Gemini responses; failure modes with the mock | Done. **No real call made** |
| Real model quality and cost | `eval/` harness on 50 to 100 consenting volunteers with DA labels | Built, **not run** (owner) |

## 2. Running the real-model evaluation

See `eval/README.md` for file formats and commands. Summary:

1. Collect 50 to 100 volunteers with written evaluation consent; three angles each; include about 15 percent deliberately poor photos (dark, blurred, heavy makeup, filter) marked `poor`. Cover the range of Indonesian skin tones.
2. Two trained DAs label each visible region for redness, flaking, and dryness_texture (0 to 3 or `unclear`); resolve disagreements together.
3. Run both models with 2 repeats: `gemini-3.5-flash-lite` (default) and `gemini-3.8-flash`.

Expected calls: photos times models times repeats, for example 240 photos x 2 x 2 = 960 calls. With the configured 3.5 Flash-Lite prices this is roughly USD 2 to 5 in total; 3.8 Flash costs more (and doubles in price from 2027-01-01).

## 3. Acceptance targets and how to tune

| Metric | Target for the pilot | If missed |
|---|---|---|
| Schema validity (after one retry) | at least 99% | Simplify the schema or prompt; check the model ID |
| Within-one-level agreement with DA (redness, flaking, dryness) | at least 80% | Raise `GEMINI_MEDIA_RESOLUTION` to `MEDIUM`; review the prompt; consider the larger model |
| Weighted kappa | at least 0.5 | As above |
| Poor photos handled safely (unusable or unclear) | at least 90% | Tighten the client quality gate thresholds (`src/domain/quality.ts`) and the prompt's unclear rule |
| Stability across repeats | at least 90% identical severities | Lower thinking level variance: try `GEMINI_THINKING_LEVEL=LOW` vs `MEDIUM`; never rely on a single photo for a raise (current rule already needs two regions at severity 2 or one at 3) |
| Calibration | observations at confidence 0.8 to 1.0 should match DA at least 70% | Move `SCORING_CONFIG.photo.minConfidence` (0.6) up |
| Latency p95 per photo | under 8 s (three photos run in parallel under the 25 s limit) | Lower media resolution or thinking level |
| Cost per photo | under USD 0.01 | Lower thinking level; consider one call for three images (D025) |

Any change to a value in `src/domain/config.ts` requires a new `SCORING_CONFIG.version`; any prompt change requires a new prompt file (`prompts/skin_observation.v2.md`) and `PROMPT_VERSION`. Both are stored with every analysis and result, so before and after can be compared.

## 4. Real-face overlay check (owner, about 15 minutes)

On a store tablet with a consenting colleague, in good light: run three consultations (front, left, right each), toggle the overlay on the result, and confirm for each angle that the forehead, cheeks, nose, perioral area, chin, and under-eye polygons sit on those areas, and that side views draw only the near cheek and under-eye area. Note any region that drifts (for example on glasses or beards) and report it; region index lists live in `src/domain/regions.ts` and can be re-derived with `npm run regions:derive` after adjusting the bounds in `scripts/derive-regions.ts`.

## 5. Performance budget (measured 2026-11-26)

Lighthouse 12, mobile emulation with simulated 4G throttling, production build on the development machine:

| Page | Accessibility | Best practices | Performance | FCP | LCP | TBT | CLS |
|---|---|---|---|---|---|---|---|
| `/masuk` | 100 | 100 | 91 | 1.1 s | 2.7 s | 260 ms | 0 |
| `/toko` | 100 | 100 | 96 | 0.8 s | 2.3 s | 170 ms | 0 |
| `/konsultasi` (welcome) | 100 | 100 | 90 | 0.8 s | 3.2 s | 200 ms | 0.002 |
| `/privasi` | 100 | 100 | 93 | 0.8 s | 2.3 s | 290 ms | 0 |
| `/admin` | 100 | 96 (logo aspect ratio, fixed afterwards) | 94 | 0.8 s | 2.6 s | 200 ms | 0 |

Budget for the pilot: LCP under 3.5 s on 4G, CLS under 0.05, interaction feedback under 100 ms (answer selection is instant; auto-advance waits 450 ms on purpose). Other measurements: questionnaire-only result under 1 s after the last answer (server compute plus one round trip); MediaPipe runtime and model about 18 MB, cached by the service worker after the first photo step; real detector ready in about 7 s on first load in headless Chromium (CPU fallback), faster on a tablet GPU. The app container uses about 60 MB of memory at idle.
