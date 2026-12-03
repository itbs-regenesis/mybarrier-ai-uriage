# Release notes

One section per release tag. Each section is the text of the matching GitHub Release. The archive and its `.sha256` file come from `scripts/make-release.ps1` (D100) and are attached to the GitHub Release; install them as described in `docs/DEPLOY.md` section 14. Decision numbers refer to `docs/DECISIONS.md`.

## How to publish a GitHub Release

1. Push the branches and the tags (`git push origin main`, `git push -u origin develop`, `git push origin --tags`).
2. On GitHub, open the repository, then **Releases**, then **Draft a new release**.
3. **Choose a tag**: the existing tag, for example `v1.2.0-event`. Target: `main`.
4. **Release title**: the heading of the section below, for example `v1.2.0-event: customer leads and finding breakdown`.
5. **Description**: paste the section below (without its heading).
6. **Attach binaries**: `releases/skinbarrier-<tag>.tar.gz` and `releases/skinbarrier-<tag>.tar.gz.sha256` from this machine.
7. Tick **Set as the latest release** for the newest tag only, then **Publish release**.

Keep the repository private: the archives contain URIAGE brand assets.

---

## v1.2.2-event: higher event caps

Date: 2026-12-03. Archive SHA-256: `f70344cddf4cd683e5ca8cd601adce050b980f474450da7a0f54f54507282af2`

- Default caps raised to 700 AI calls a day (about 233 consultations) and a USD 12 budget (D122). Cost figures updated for prompt v8: about USD 0.0035 per call.
- Update notes: a value in the server's `.env` overrides these defaults, so check `AI_DAILY_CALL_CAP` and `AI_MONTHLY_BUDGET_USD` there. The Google account needs the credit (or active billing) and a request quota of at least 700 a day. No code or database change since v1.2.1-event; this archive includes v1.2.0 and v1.2.1, so read their notes too.

## v1.2.1-event: more Dermo Advisors and email validation fix

Date: 2026-12-03. Archive SHA-256: `8d333dcd38507699fc96305aa96158b4002e4b7da6c3b66f4cb027caf66a55a4`

- Dermo Advisor list: BOGI, AYA, and YATI added (D120).
- Fix: the browser accepted email addresses that the server refused, for example a comma typed instead of a dot, so saving failed with a general error (D121).
- Update notes: the `migrate` service applies migration `0003_da_names`. No change to consent text, AI prompt, scoring, or product mapping. This archive includes everything in v1.2.0-event, so installing it directly from v1.1.4-event is fine; read the v1.2.0-event notes below first.

## v1.2.0-event: customer leads and finding breakdown

Date: 2026-12-03. Archive SHA-256: `83f16d6def6fb6f42b5aeb684918a603abfc652907ec154ba27cd27450bfefc9`

- "Kirim Analisis ke Email" is now on "Catat Hasil Konsultasi", together with optional customer name, phone, and email (D115). The result page keeps one button.
- Customer leads are stored with consent (new `leads` table, consent text `0.3-draft`, D116), and Admin has a Leads page with CSV export (D117).
- AI prompt `skin_observation.v8`: enlarged pores as a new category, and what was seen inside each category, for example active pimple or red mark (D118).
- New "Rincian Temuan" section; the area table lists every finding; up to 8 numbered callouts and 12 location boxes per finding (D119).
- Fixes: `purge --apply` failed on a removed table; failed database queries could log their parameters.
- Update notes: the `migrate` service applies migration `0002_leads` and seeds the new consent version. The consent text changed and needs Legal approval; if `CONSENT_APPROVED=true` is set on the server, check this first. Run one real photo analysis after the update (the AI response schema changed).

## v1.1.4-event: prompt v7

Date: 2026-12-01. Archive SHA-256: `e35146e838ee50ef03463f7663ec803c2853d4eb4a96cee1a21639a193685414`

- AI prompt `skin_observation.v7` (D114): spot decision rules, so active blemishes are no longer reported as dark spots. Red, pink, red-brown, raised, or white-centred spots, skin-coloured bumps, and blackheads are blemishes; dark_spot is only for flat brown or grey spots.
- Redness is reported around clustered blemishes and described for medium and deeper skin tones.
- A seven-item checklist per region, blemish severity by count, and a final self-check before the answer.
- Up to 12 location boxes per finding (was 8).
- The customer-text blocklist adds clinical spot names (pustul, papul, nodul, kista, cyst, abses, abscess).
- No change to the questionnaire, scoring, profile, or product mapping.

## v1.1.3-event: iPad result fix and browser error reports

Date: 2026-12-01. Archive SHA-256: `95fd8dba59fa41e395878aa6f03f03d1d1b4c07415e8af7ab3d859c0d5671b00`

- Result sections can no longer stay hidden: a geometry fallback reveals them even when the browser's IntersectionObserver does not report (D111). Fixes the iPad report where only the profile card showed.
- Each result section has its own error boundary; browser errors are logged on the server as `client.error`, without personal data (D112).
- DA runbook: device auto-framing (Center Stage on iPad, Auto framing on Galaxy Tab) explained; the app never zooms the camera (D113).
- New end-to-end test of the photo flow on iPad sizes in WebKit.

## v1.1.2-event: product packshots

Date: 2026-11-30. Archive SHA-256: `b3ec0ee6944299dc14baf6a0ebe16f0098aae163338fd5c684243e53593d5339`

- Packshots for Bariéderm Cica Cleansing Gel, Dépiderm Cleansing Foam, Xémose C8+ Cleansing Oil, Hyséac Serum, Bariésun SPF50+ Mat Fluid, and Bariésun SPF50+ Aqua Fluid, with backgrounds removed (D109). The `migrate` service seeds the image paths on update.
- iPhone PDF: each section is redrawn until complete, so a picture that appears once is no longer blank (D110).

## v1.1.1-event: email sender, side photos, lighter hover

Date: 2026-11-30. Archive SHA-256: `e31ca6e6ed8ea74cd53bac276dcb90709b7a9d8de67e66423a1fe3ee13b33719`

- SMTP envelope sender is `SMTP_USER`, which fixes "550 Sender verify failed" (D106).
- Side photos assess the forehead, nose, chin, and perioral skin as well as the near cheek; prompt v6 (D107).
- Lighter hover effects, paused while scrolling (D108).

## v1.1.0-event: launch hardening and event feedback

Date: 2026-11-30. Archive SHA-256: `09e12c7a7e949265f31b8ca74e702361ebcbeeda9e053219c08e86dcc1ba9662`

- Email subject "URIAGE AI-Based Skin Barrier Analysis" (D093).
- AI retry with back-off and event caps sized to the remaining credit (D094, D096).
- Security review and hardening (D095).
- Deployment on `regenesis2` behind Traefik, release archives from tags (D097 to D100).
- Recommendation review: Hyséac Serum for blemish, Bariésun sunscreen as the morning step (D101).
- AI sensitivity and pins at every location, prompt v5 (D102).
- Smoother screen transitions, iPhone PDF images, responsive polish (D103 to D105).

## v1.0.0-event: first event release

Date: 2026-11-27. Archive SHA-256: `54ee16d9c7c21911143af779a0af327db95a64b2190e6cb6d3c1698018ca0659`

- Event edition: public consultation without login, consent, age range, six questions, three guided photos, AI observation, profile, annotated photos, routine, email PDF, DA outcome, and admin.
