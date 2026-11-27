# Deployment (owner runbook)

Target: the Regenesis server that already runs Tractivity. Skin Barrier Check runs as a separate Docker Compose project (`skinbarrier`) with its own PostgreSQL container, volume, backups, and port `127.0.0.1:3100` (Tractivity uses 3000). Nothing is shared with Tractivity except, optionally, the front door.

All commands run on the server, in the repository folder (examples use `/opt/skinbarrier`). Claude Code never runs anything on the server.

> **Pilot gate.** Do not start the pilot until Legal has approved the consent text and privacy notice (`docs/PRIVACY.md` section 7) and `CONSENT_APPROVED=true` is set. Until then DAs and admins see a "DRAFT" banner.

## 1. Prerequisites

- Docker Engine 24 or newer with the Compose plugin (`docker compose version`).
- A subdomain for the app (placeholder `skin.example.invalid` until decided, OPEN_ITEMS O13) pointing to the server, or a Cloudflare Tunnel.
- About 2 GB free disk for images, plus backups.

## 2. First installation

```bash
sudo mkdir -p /opt/skinbarrier && sudo chown "$USER" /opt/skinbarrier
git clone <repository-url> /opt/skinbarrier      # or copy the skin-barrier-app folder
cd /opt/skinbarrier
git checkout main

cp .env.example .env
chmod 600 .env
# Generate secrets (run five times, paste each into .env):
openssl rand -base64 48 | tr -d '\n=/+' | cut -c1-48
```

Edit `.env`:

| Variable | Value |
|---|---|
| `APP_URL` | `https://<your subdomain>` (exact, no trailing slash) |
| `DOMAIN` | `<your subdomain>` (Caddy only) |
| `APP_SECRET`, `POSTGRES_PASSWORD`, `APP_DB_PASSWORD`, `MIGRATOR_DB_PASSWORD` | four different generated secrets |
| `ADMIN_PASSWORD` | a fifth generated secret: the only password of the admin pages (no user accounts) |
| `TRUSTED_PROXY` | `caddy` or `cloudflare` (see step 3) |
| `PRIVACY_CONTACT` | the contact channel approved by Legal |
| `AI_PROVIDER` | keep `mock` for now (step 8 enables Gemini) |
| `EMAIL_PROVIDER` | keep `mock` for now (step 8b enables real email) |
| `CONSENT_APPROVED` | keep `false` until Legal approves |

Build and start (migrations and the seed run automatically in the one-shot `migrate` service):

```bash
docker compose --env-file .env up -d --build
docker compose --env-file .env ps                 # db healthy, migrate exited 0, app healthy, backup running
curl -s http://127.0.0.1:3100/api/health          # {"status":"ok","db":"ok",...}
docker compose --env-file .env logs migrate       # db.migrate ok, db.seed ok
```

## 3. Front door (choose one)

**A. Cloudflare Tunnel (no open ports).** In the Cloudflare dashboard create a tunnel (or add a public hostname to Tractivity's tunnel). Put the token in `TUNNEL_TOKEN`, set `TRUSTED_PROXY=cloudflare`, and start with the profile:

```bash
docker compose --env-file .env --profile tunnel up -d
```

Public hostname service: `http://app:3000` (own tunnel). If you reuse Tractivity's tunnel container instead, connect it to this project's network and use `http://skinbarrier-app-1:3000`:

```bash
docker network connect skinbarrier_default <tractivity cloudflared container name>
```

**B. Caddy on this project (ports 80 and 443 free).** Set `DOMAIN`, `TRUSTED_PROXY=caddy`, then:

```bash
docker compose --env-file .env --profile caddy up -d
```

**C. Reuse Tractivity's Caddy (ports 80 and 443 already taken).** Keep `TRUSTED_PROXY=caddy`. Connect Tractivity's Caddy container to this network and add a site block to Tractivity's Caddyfile, then reload Caddy:

```bash
docker network connect skinbarrier_default <tractivity caddy container name>
```

```
skin.example.invalid {
	encode zstd gzip
	request_body {
		max_size 20MB
	}
	reverse_proxy skinbarrier-app-1:3000 {
		header_up X-Forwarded-For {remote_host}
	}
}
```

Check from outside: `curl -sI https://<subdomain>/` shows `strict-transport-security` and `content-security-policy`.

## 4. Admin access

There are no user accounts (event edition). The analysis opens at `https://<subdomain>/` for everyone; the admin pages at `https://<subdomain>/admin` ask for `ADMIN_PASSWORD` from `.env`. Change the password by editing `.env` and running `docker compose --env-file .env up -d app` (every admin is signed out). The Guardian store list and the DA names are in `src/domain/event.ts`; change them there and redeploy (section 9).

## 5. Store tablets

1. Open `https://<subdomain>` in Chrome and add it to the home screen (installs the PWA).
2. Check the tablet's internet connection (the app is online only) and run one test consultation.
3. Allow the camera when asked the first time (it is requested only at the photo step, after both consents).
4. Give each DA the one-page guide `docs/RUNBOOK_DA.md`.

## 6. Backups and restore

- The `backup` service writes a `pg_dump` (custom format) at start and daily at `BACKUP_HOUR` (default 02:00 Asia/Jakarta) into `./backups`, keeping `BACKUP_KEEP_DAYS` (default 14) days. Copy `./backups` off the server regularly (for example `rsync` to another machine).
- Manual backup now: `docker compose --env-file .env restart backup` (writes one at start).
- Restore (stops the app, restores, re-applies grants and migrations, starts the app):

```bash
bash docker/ops/restore.sh backups/skinbarrier-YYYYMMDD-HHMMSS.dump
```

- Restore drill (recommended monthly): restore the latest dump into a scratch project and check the health endpoint:

```bash
cp .env /tmp/drill.env && sed -i 's/^APP_PORT=.*/APP_PORT=3190/' /tmp/drill.env
docker compose -p skinbarrier-drill --env-file /tmp/drill.env up -d db
docker compose -p skinbarrier-drill --env-file /tmp/drill.env exec -T db pg_restore -U postgres -d skinbarrier --no-owner --role=skinbarrier_migrator < backups/<latest>.dump
docker compose -p skinbarrier-drill --env-file /tmp/drill.env exec -T db psql -U postgres -d skinbarrier -c "select count(*) from consultations"
docker compose -p skinbarrier-drill --env-file /tmp/drill.env down -v && rm /tmp/drill.env
```

## 7. Retention purge (monthly)

```bash
docker compose --env-file .env --profile tools run --rm tools node_modules/.bin/tsx scripts/purge.ts            # dry run: shows counts
docker compose --env-file .env --profile tools run --rm tools node_modules/.bin/tsx scripts/purge.ts --apply    # deletes
```

Cron example (03:00 on the first day of each month):

```
0 3 1 * * cd /opt/skinbarrier && docker compose --env-file .env --profile tools run --rm tools node_modules/.bin/tsx scripts/purge.ts --apply >> /var/log/skinbarrier-purge.log 2>&1
```

## 8. Enabling real photo analysis (Gemini), only when you decide

1. Create or choose a Google Cloud project **with billing enabled** (paid tier; the free tier allows Google to use the data, which is not acceptable here). Create an API key restricted to the Generative Language API.
2. In `.env`: `GEMINI_API_KEY=<key>`, `GEMINI_PAID_TIER_CONFIRMED=true`, `AI_PROVIDER=gemini`. Keep `GEMINI_MEDIA_RESOLUTION=HIGH` (precise finding locations, D092; MEDIUM is the minimum, D085). Check `GEMINI_MODEL` (default `gemini-3.5-flash-lite`) and the prices `AI_PRICE_INPUT_PER_MTOK_USD` and `AI_PRICE_OUTPUT_PER_MTOK_USD` against the official pricing page. Set `AI_DAILY_CALL_CAP` and `AI_MONTHLY_BUDGET_USD` for the expected volume: one consultation is 3 calls (up to 6 with retakes) and about 0.008 USD (measured 2026-11-27). For example 1000 consultations a day need `AI_DAILY_CALL_CAP=3000` or more; 10000 consultations a month need about 80 USD plus a margin. The admin page can lower these caps but never raise them above `.env`. When a cap is reached the photo step is skipped and the result comes from the questionnaire (D094).
3. Apply: `docker compose --env-file .env up -d app` (a restart does not re-read `.env`).
4. Check the key and the model with one real call (paid) on a photo of a consenting colleague (JPEG, at most 1024 px), copied into `./eval/smoke.jpg`:

```bash
docker compose --env-file .env --profile tools run --rm tools node_modules/.bin/tsx scripts/ai-smoke.ts --image eval/smoke.jpg --confirm-paid
```

   It prints the validated observation per region, tokens, latency, and the estimated cost. Delete the photo afterwards.
5. Run one test consultation with photos; check **Admin > Penggunaan AI** for tokens, latency, and estimated cost.
6. Kill switch: **Admin > Penggunaan AI > Analisis foto AI aktif** (immediate), or `AI_PROVIDER=mock` plus step 3.
7. Run the evaluation (`eval/README.md`, `docs/EVALUATION.md`) before the pilot to tune thresholds.

## 8b. Enabling email ("Kirim Analisis ke Email")

The PDF is made in the customer's browser and forwarded by the server. Choose one provider:

- **Resend** (simplest): create an account at resend.com, verify a sender domain (DNS records), create an API key, then set `EMAIL_PROVIDER=resend`, `RESEND_API_KEY=<key>`, and `EMAIL_FROM="URIAGE AI-Based Skin Barrier Analysis <no-reply@your-verified-domain>"`.
- **SMTP** (for example Google Workspace or Microsoft 365): set `EMAIL_PROVIDER=smtp`, `SMTP_HOST`, `SMTP_PORT` (587 with `SMTP_SECURE=false`, or 465 with `SMTP_SECURE=true`), `SMTP_USER`, `SMTP_PASS` (an app password), and `EMAIL_FROM` with that mailbox.
- **SMTP on cPanel hosting** (company mailbox): in cPanel open Email Accounts, create a dedicated mailbox (for example `skincheck@company-domain`), then Connect Devices: "Secure SSL/TLS Settings" lists the outgoing server and port. Set `SMTP_HOST` to that server (usually `mail.company-domain`, or the hosting server name when the certificate does not cover `mail.`), `SMTP_PORT=465` with `SMTP_SECURE=true` (or 587 with `SMTP_SECURE=false`), `SMTP_USER` to the full address, `SMTP_PASS` to the mailbox password, and `EMAIL_FROM="URIAGE AI-Based Skin Barrier Analysis <skincheck@company-domain>"`. In cPanel Email Deliverability, make sure SPF and DKIM show "Valid" so the PDF does not land in spam. Check the host's hourly sending limit (often 100 to 500 per hour); `EMAIL_DAILY_CAP` should stay below it.

Apply with `docker compose --env-file .env up -d app`, then send one test email:

```bash
docker compose --env-file .env --profile tools run --rm tools node_modules/.bin/tsx scripts/email-test.ts --to you@example.com
```

Caps: `EMAIL_MAX_PER_CONSULTATION` (3) and `EMAIL_DAILY_CAP` (300). The address and the PDF are never stored or logged.

## 9. Update

```bash
cd /opt/skinbarrier
docker compose --env-file .env restart backup          # fresh backup before the update
docker tag skinbarrier:latest skinbarrier:prev
docker tag skinbarrier-tools:latest skinbarrier-tools:prev
git pull
docker compose --env-file .env up -d --build            # migrate runs before the new app starts
curl -s http://127.0.0.1:3100/api/health
```

## 10. Rollback

```bash
docker tag skinbarrier:prev skinbarrier:latest
docker tag skinbarrier-tools:prev skinbarrier-tools:latest
docker compose --env-file .env up -d --no-build app
```

Migrations only move forward. If the failed update included a new migration that the previous version cannot work with, restore the backup taken before the update (section 6) after rolling back the images.

## 11. Operations

| Task | Command |
|---|---|
| Logs | `docker compose --env-file .env logs -f app` (JSON, no personal data) |
| Status | `docker compose --env-file .env ps` |
| Restart app after `.env` change | `docker compose --env-file .env up -d app` |
| Change the admin password | Edit `ADMIN_PASSWORD` in `.env`, then `docker compose --env-file .env up -d app` |
| Approve consent after Legal sign-off | Update the text in `src/copy/id.ts` with a new `consent.version` if it changed, deploy, then set `CONSENT_APPROVED=true` and `up -d app` |
| Resource use | `docker stats --no-stream` (app about 60 MB at idle, limit 512 MB) |

## 12. Troubleshooting

| Symptom | Check |
|---|---|
| `migrate` exits non-zero | `docker compose logs migrate`; a changed consent text without a new version stops the seed on purpose |
| Login works but every write says "Permintaan ditolak demi keamanan" | `APP_URL` must equal the exact public origin the browser uses |
| Everyone shares one rate limit | `TRUSTED_PROXY` must match the front door (caddy or cloudflare) |
| Result says photo analysis is unavailable | Admin > Penggunaan AI: kill switch off, daily cap, or monthly budget reached |
| "Koneksi internet terputus" or "Sebentar, ada kendala" | The tablet lost internet, or the app is not reachable (`/api/health`); fix and tap "Coba Lagi" |
| Analyses always look the same, with "Mode simulasi" on the result | `AI_PROVIDER` is still `mock`; enable Gemini (section 8) |
| Animations look static | The device has reduced motion on (Windows: Settings > Accessibility > Visual effects > Animation effects; Android: Remove animations). The app then runs a gentle mode (D082) |
| Email not arriving | `EMAIL_PROVIDER` still `mock`, sender domain not verified, or the mail is in spam; run `scripts/email-test.ts` and check `docker compose logs app` for `email.failed` |
| Admin page says it is not enabled | `ADMIN_PASSWORD` is empty in `.env` |
| Camera does not start | The site must be HTTPS; check the browser camera permission; the upload fallback still works |
