# Launch checklist (go or no-go)

Event edition of URIAGE AI-Based Skin Barrier Analysis on `regenesis2` (deployment: `docs/DEPLOY.md`). State on 2026-11-27, pre-filled from `docs/OPEN_ITEMS.md` and the current build. **Go** for the public launch only when every blocking item shows **Done** with its evidence. Update the Status and Evidence columns as items close.

Status values: **Done**, **Partly**, **Open**.

## 1. Blocking for the public launch

| # | Item | Owner | Status | Evidence or next step | Blocking |
|---|---|---|---|---|---|
| B1 | Legal approval of the consent text (version `0.3-draft`, `src/copy/id.ts`, including the contact and marketing checkboxes, O33), then `CONSENT_APPROVED=true` on the server | Legal, Owner | Open | Draft shipped with a DRAFT banner (O04). If Legal changes the text: new `consent.version`, release, update | Yes |
| B2 | Legal approval of the privacy notice (`/privasi`, `docs/PRIVACY.md`), consent evidence retention (O24), erasure process without a deletion code (O28), emailed PDF with face photos and the email provider's data terms (O29) | Legal | Open | Drafts in `docs/PRIVACY.md`; contact regenesis.co.id (O05 done) | Yes |
| B3 | Disclaimer text approved, and a DPIA completed | Legal, Regulatory | Open | Disclaimer on every result and in the email (O04, O06) | Yes |
| B4 | Brand and regulatory approval of the URIAGE logo, product images, and the "skin barrier" wording | Brand, Regulatory | Open | Prototype assets and wording in use (O06) | Yes |
| B5 | CMP confirmation of the Indonesian product descriptions (O07), the photo priority rule (O09, D089), and the routine cleanser mapping with its descriptions (O31, D091) | CMP | Open | Current mapping is the prototype port plus D089 and D091 | Yes |
| B6 | Real-face verification on at least three consenting colleagues on the actual store tablet: overlay alignment (O21), quality gate thresholds in store lighting (O22), finding locations with Gemini (O23, O30) | Owner, DA | Partly | The owner ran live Gemini sessions on 2026-11-26 and 2026-11-27 (12 calls, all successful, about 3.5 s, consistent findings). Still needed: three colleagues on the store tablet, with prompt v4 | Yes |
| B7 | Production secrets in place on the server: `APP_SECRET`, three database passwords, `ADMIN_PASSWORD` (12 characters or more), production Gemini key with a Cloud Billing budget alert, production mailbox password | Owner | Open | `docs/DEPLOY.md` section 4; generated and typed on the server only | Yes |
| B8 | DNS `A` record for the subdomain resolves to `103.168.189.123`, and HTTPS works with a Let's Encrypt certificate, HSTS, and CSP | Owner | Open | `docs/DEPLOY.md` sections 5 and 6 (`nslookup`, `getent hosts`, `curl -sI`, Traefik log) | Yes |
| B9 | First backup verified: the dump at start, and the scheduled dump the next morning | Owner | Open | `docs/DEPLOY.md` section 9 | Yes |
| B10 | Kill switch tested on the server: AI off gives a questionnaire result, AI on again | Owner | Open | `docs/DEPLOY.md` section 7 | Yes |
| B11 | Admin password set and stored in the company password manager, shared only with the people who need the CSV export | Owner | Open | O27 | Yes |
| B12 | Event caps set: `AI_DAILY_CALL_CAP=700`, `AI_MONTHLY_BUDGET_USD=12`, `EMAIL_DAILY_CAP` below the hosting's hourly limit; Google credit of at least USD 12 (or active billing) and a request quota of at least 700 a day | Owner | Open | Defaults in `.env.example` (D122); check the server's `.env`; `docs/DEPLOY.md` section 13 | Yes |
| B13 | Real email works from the server: SPF and DKIM "Valid", one test email received | Owner | Partly | Works from the development laptop (O26 done); repeat on the server, `docs/DEPLOY.md` section 12 | Yes |
| B15 | One real photo analysis with prompt v8 succeeds (`ai:smoke`, one paid call) and Admin > Penggunaan AI shows status ok | Owner | Open | D118: the response schema changed | Yes |
| B14 | Release built from the tag `v1.2.0-event`, SHA-256 verified on the server | Owner | Open | `docs/DEPLOY.md` sections 2 and 3 | Yes |

## 2. Not blocking, but tracked

| # | Item | Owner | Status | Evidence or next step | Blocking |
|---|---|---|---|---|---|
| N1 | UptimeRobot monitor on `https://<domain>/api/health` | Owner | Open | `docs/DEPLOY.md` section 10 | No |
| N2 | Weekly off-server copy of `.env` and `backups` to `C:\SecureBackup\skinbarrier` (encrypted disk) | Owner | Open | `docs/DEPLOY.md` section 9 | No |
| N3 | Restore drill once before the event | Owner | Open | `docs/DEPLOY.md` section 9 | No |
| N4 | DA runbook (`docs/RUNBOOK_DA.md`) handed out and one practice consultation per DA | Owner, DA | Open | | No |
| N5 | A named person on call during the four event days, with the admin password, server access, and the kill switch | Owner | Open | | No |
| N6 | Packshots for the three cleansers, Hyséac Serum, and the two Bariésun sunscreens | Brand | Done 2026-11-30 | D109; the `migrate` service seeds the image paths on update | No |
| N7 | After day 1: compare the cost in Admin > Penggunaan AI with the Google billing page, and adjust the prices or caps | Owner | Open | D096 | No |
| N8 | DA notes field: keep or remove (personal data risk) | Legal, CMP | Open | O25; kept, with an on-screen instruction | No |

## 3. Residual risks

- **The consultation page is public by design** (event edition, no login, D067). A bot could consume the daily AI cap or the daily email cap, after which customers get a questionnaire-only result or cannot email the PDF that day. Mitigations in place: do not announce the URL widely before the event; per-address rate limits (150 photo analyses and 60 emails an hour, D095, D096); per-consultation caps (6 AI calls, 3 emails); the daily and monthly caps; Admin > Penggunaan AI to watch usage; and the kill switch.
- **The report PDF is made in the browser**, so a determined abuser could email a PDF of their own through a finished consultation. The caps above bound this (D095).
- **The AI is an observation aid, not a diagnosis.** The profile is computed by code; the photo can raise it by at most one level. Wrong boxes on unusual photos remain possible until B6 is done.
- **Single server, single disk.** Mitigated by daily dumps, the off-server copy (N2), and the restore drill (N3).

## 4. Optional hardening (future, not in this release)

- A bot challenge before the photo step, if abuse is seen. A hosted challenge (for example Cloudflare Turnstile) needs a CSP exception for a third-party origin, which the current rules forbid (CLAUDE.md section 5), so it needs an explicit decision first.
- Server-side rendering of the PDF so only the server's own report can be emailed.
- An app container healthcheck in `docker-compose.yml` for `sbdc ps`.
