# Open Items

Items that need the owner, CMP, Brand, or Legal. Each item has a working default so development never blocks. "Needed by" is the latest phase that can absorb the answer without rework.

| # | Item | Owner of the answer | Working default | Needed by |
|---|---|---|---|---|
| O01 | **Model choice.** The prompt's default `gemini-2.5-flash` shuts down on 2026-12-01 and the 2.5 family is limited to existing users (D017). Confirm `gemini-3.5-flash-lite` as the default and `gemini-3.8-flash` as the comparison model. | Owner | `gemini-3.5-flash-lite` | Phase 5 |
| O02 | **Paid tier.** A billing-enabled Google Cloud project for the Gemini API key, and written confirmation that it is on the paid tier (D023). The owner adds `GEMINI_API_KEY` himself. | Owner | `AI_PROVIDER=mock`, real calls impossible | Phase 5 live test |
| O03 | **Cost per consultation.** Estimated 0.002 to 0.005 USD per angle, so about 0.006 to 0.014 USD for three angles (D025). The "under one cent" goal holds per photo; per consultation it may not. Decide whether the target is per photo or per consultation. | Owner | Per photo; one-call-for-three-images option evaluated | Phase 7 |
| O04 | **Consent and privacy text.** Draft by us, final wording by Legal; DPIA advisable before the pilot. Pilot must not start while `CONSENT_APPROVED=false`. | Legal | Draft v0.1 shipped with a DA-only "DRAFT" banner | Before pilot |
| O05 | **Controller contact.** Contact channel for PT Regenesis Indonesia shown in the consent and privacy notice (`PRIVACY_CONTACT`). | Owner, Legal | Placeholder from env | Phase 2 |
| O06 | **Brand and regulatory approval** of the "skin barrier" wording, the use of the URIAGE logo and product images, and the disclaimer text. | Brand, Regulatory | Prototype assets and wording, marked internal | Before pilot |
| O07 | **Indonesian product descriptions.** The prototype has only short English role lines (for example "Soothe & refresh"). CMP-approved Indonesian copy is needed; until then a neutral translation of the role line is shown, with no claims. | CMP | Neutral translation of the prototype role line | Phase 2 |
| O08 | **Question translations.** Six questions and options in formal Indonesian for CMP review of clinical meaning (D038). | CMP | Our translation, listed side by side in Phase 2 | Phase 2 review |
| O09 | **Photo override rule.** The prototype replaced the three-product list with one product when the photo shows flakes or redness (D028). Since D089 (owner) that priority product goes first and the base routine stays. Confirm this and our mapping from observations to that finding (D029). | CMP | Priority product first, routine kept (D089) | Before the pilot |
| O10 | **Profile naming.** "A. Stable / B. Stressed / C. Fragile" plus the prototype's Indonesian headlines (D031). | CMP, Brand | Both shown | Phase 2 |
| O11 | **Sun protection.** No URIAGE sun product is in the prototype map, so routines have no sun step (D039). Bariésun SPF50+ exists in the Guardian range; add it to the map if CMP wants a morning sun step. | CMP | No sun step | Phase 2 |
| O12 | **Retention period.** 24 months, adults only (18+). | Legal | 24 months | Phase 6 |
| O13 | **Hosting.** Subdomain on the Regenesis server next to Tractivity; front door (Cloudflare Tunnel or Caddy). | Owner | `skin.example.invalid` placeholder, port 3100 | Phase 7 |
| O14 | **Master data.** Resolved for the event: 34 Guardian stores and 5 DA names supplied by the owner (`src/domain/event.ts`). Reward options still default to None, Sample, GWP, PWP. | Owner | Event lists in code | Done |
| O15 | **Safety screening question** (pain, bleeding, swelling, rapidly spreading rash), behind `SAFETY_QUESTION_ENABLED`. | CMP | Off | Phase 2 (built, off) |
| O16 | **QR self-scan mode** (customer's own phone). Out of scope for Phases 0 to 7; the API is designed so a short-lived single-use token could open a customer session later. | Owner | Not built | After Phase 7 |
| O17 | **Evaluation photo set.** 50 to 100 consenting volunteers with DA labels per region; never committed. | Owner | Harness built, not run | Phase 7 |
| O18 | **PostgreSQL version.** 18 (matches the shared server) instead of the prompt's 16 (D005). | Owner | 18 | Phase 1 |
| O19 | **SKU count field.** Exact number instead of the prototype's "4+" bucket (D035). | CMP | Exact number | Phase 3 |
| O20 | **Store naming.** The event uses the Guardian names exactly as supplied (for example GUARD LIVING WORLD GRAND WISAT, kept as given). | Owner | As supplied | Done |
| O21 | **Real-face overlay check.** Region polygons and the quality gate are verified on the canonical face model and synthetic video only; confirm alignment on a few consenting colleagues on a store tablet (docs/EVALUATION.md section 4). | Owner | Synthetic verification only | Before pilot |
| O22 | **Quality gate thresholds on real tablets** (brightness, sharpness, colour cast, filter heuristic) may need tuning to store lighting. | Owner, DA | Defaults in `src/domain/quality.ts` | Pilot week 1 |
| O23 | **First live Gemini call.** Done 2026-11-26 with the owner's approval on a synthetic illustrated face: it found and placed every drawn finding (D088). Still to do: a few consenting real faces. | Owner | Resolved for the request shape | Before the pilot |
| O24 | **Consent evidence retention** after data deletion: 12 months beyond the data retention by default (`CONSENT_EVIDENCE_EXTRA_MONTHS`). | Legal | 12 months | Before pilot |
| O25 | **DA notes field** may attract personal data despite the instruction; keep, or remove the field. | Legal, CMP | Kept, with an on-screen instruction | Before pilot |
| O26 | **Email sender.** Choose Resend (needs a verified sender domain, for example a subdomain of regenesis) or an SMTP mailbox, and set `EMAIL_FROM`. Until then `EMAIL_PROVIDER=mock` sends nothing. | Owner | mock | Before the event |
| O27 | **Admin password.** Set a long random `ADMIN_PASSWORD` in the server `.env` and share it only with the people who need the CSV export. | Owner | Admin disabled when empty | Deployment |
| O28 | **Erasure without a deletion code** (D077): a customer can only be identified by consultation id, which the customer does not see. Legal to confirm the request process (for example by date, time, and store). | Legal | Admin deletes by id | Before the event |
| O29 | **Emailed PDF contains face photos** and passes through the email provider; specific consent is asked on the email page. Legal to confirm the wording and the provider's data terms. | Legal | Consent checkbox on the email page | Before the event |
| O30 | **Location accuracy with the real model.** The v2 prompt asks Gemini for a box per spot or patch; check on a few consenting colleagues (and in `eval/`) that the markers land on the visible features, and compare MEDIUM with HIGH media resolution. | Owner | MEDIUM resolution; boxes outside the region are dropped | Before the pilot |
| O31 | **Routine cleansers** (D091): CMP to confirm the concern to cleanser mapping and the three Indonesian descriptions; Brand to supply transparent PNG packshots `product-bariederm-clean.png`, `product-depiderm-clean.png`, `product-xemose-clean.png` for `public/assets` (then `npm run db:seed`). | CMP, Brand | Products shown with a neutral mark until the images exist | Before the event |
