# Evaluation harness (real model)

Built in Phase 7, run later by the owner on a labelled set of photos from 50 to 100 consenting volunteers. Photos, labels, and reports stay in this folder and are **gitignored**: never commit them.

## Before you start

1. Written consent from every volunteer for this evaluation (separate from the in-store consent), stating that the photo is sent to Google Gemini (paid tier) and deleted after the evaluation.
2. A billing-enabled Google Cloud project, `GEMINI_API_KEY` in the environment, `AI_PROVIDER=gemini`, `GEMINI_PAID_TIER_CONFIRMED=true`, and the current prices in `AI_PRICE_INPUT_PER_MTOK_USD` and `AI_PRICE_OUTPUT_PER_MTOK_USD`.
3. Photos taken through the app's own pipeline conditions: JPEG, long edge at most 1024 px, no filter. Include a share of deliberately poor photos (dark, blurred, heavy makeup) marked `poor`.

## Files

```
eval/
  photos/            v001_front.jpg, v001_left.jpg, ... (gitignored)
  photos.csv         photo,angle,quality
  labels.csv         photo,region,type,severity
  reports/           written by the harness (gitignored)
```

`photos.csv`, one row per photo: `angle` is `front`, `left`, or `right`; `quality` is `good` or `poor`.

`labels.csv`, one row per photo, region, and observation type that the DA judged: `region` is one of `forehead, left_cheek, right_cheek, nose, chin, perioral, under_eye_left, under_eye_right` (the person's own left and right); `type` is one of `redness, flaking, dryness_texture, shine_oiliness, blemish, dark_spot, dullness`; `severity` is `0` to `3` or `unclear`. Label at least redness, flaking, and dryness_texture for every visible region, because those drive the profile.

## Run

```
# Prints the planned number of calls and a cost estimate, then refuses without the flags:
npm run eval -- --models gemini-3.5-flash-lite,gemini-3.8-flash --repeats 2

# Real run (paid):
AI_PROVIDER=gemini GEMINI_PAID_TIER_CONFIRMED=true npm run eval -- --models gemini-3.5-flash-lite,gemini-3.8-flash --repeats 2 --confirm-paid
```

On the server, the same command runs in the tools image: `docker compose --env-file .env run --rm -v "$PWD/eval:/app/eval" tools node_modules/.bin/tsx eval/run.ts --models ... --confirm-paid`.

## Report

`reports/report-<date>.md` compares the models side by side:

- schema validity rate (share of calls that returned valid JSON after one retry),
- agreement with the DA labels: exact, within one level, quadratic weighted kappa, and exact agreement per region,
- calibration: for flagged observations, how often the severity matches the DA per confidence bin,
- poor photos: share handled safely (marked unusable or only `unclear` and `none`),
- stability: share of identical severities between repeated runs of the same photo,
- latency p50 and p95, tokens (input, output, thinking), estimated cost per photo and in total.

Decision rules and thresholds to tune from the report are in `docs/EVALUATION.md`.
