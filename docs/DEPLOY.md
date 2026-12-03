# Deployment (owner runbook): regenesis2

Target: the server `regenesis2` (Ubuntu 22.04, public IP `103.168.189.123`, 16 GB RAM, about 45 GB free disk), which already runs the vendor's stack (project `app`, Traefik on ports 80 and 443) and Tractivity (project `tractivity`). URIAGE AI-Based Skin Barrier Analysis runs as its own Docker Compose project `skinbarrier` with its own PostgreSQL container, volume, backups, and localhost port `127.0.0.1:3100`. Its front door is the vendor's Traefik, joined through the overlay `docker/compose.traefik.yml` (D097).

Every command on the server is run by the owner. Claude Code never connects to the server.

> **Launch gate.** Do not open the app to the public until `docs/LAUNCH_CHECKLIST.md` shows every blocking item as done, in particular Legal approval of the consent text and privacy notice, and `CONSENT_APPROVED=true`. Until then the admin pages and the DA outcome form show a "DRAFT" banner.

## 1. What this deployment touches, and what it never touches

| Touches | Never touches |
|---|---|
| The folder `/home/itbs/skinbarrier` | The vendor's stack (project `app`), its containers, routers, and volumes |
| A new Compose project `skinbarrier` (containers `skinbarrier-*`, volume `skinbarrier_pgdata`, network `skinbarrier_default`, images `skinbarrier` and `skinbarrier-tools`) | Tractivity (`/home/itbs/tractivity`, project `tractivity`) |
| Membership of the existing network `app_e2e` (app container only) | The network `app_e2e` itself (declared external: never created or removed here) |
| New Traefik labels, every name starting with `skinbarrier` | ufw, SSH, Tailscale, system packages, other volumes |
| One DNS `A` record in cPanel | Any other DNS record |

**Full removal**, if ever needed:

```bash
cd /home/itbs/skinbarrier
sbdc down            # stops and removes the containers; the data volume stays
sbdc down -v         # only if the data must be deleted too (take a final backup first)
sudo docker image rm skinbarrier:latest skinbarrier-tools:latest skinbarrier:prev skinbarrier-tools:prev
```

Then delete the `A` record in cPanel Zone Editor (section 5) and, when no longer needed, the folder `/home/itbs/skinbarrier`. Traefik drops the routers by itself when the container stops.

## 2. Release archive (on the owner's Windows laptop)

The server is updated by copying an archive, not with git (same as Tractivity). The archive is built from a committed, annotated tag with `git archive`, so it can only contain committed files: never `.env`, secrets, `node_modules`, `.next`, test results, evaluation photos, backups, or untracked files.

```powershell
cd "C:\01_Workspace\Projects\AI-Based Skin Analyzer and Skincare Recomendation\skin-barrier-app"
powershell -ExecutionPolicy Bypass -File scripts\make-release.ps1 -Tag v1.0.0-event
```

The script writes `releases\skinbarrier-<tag>.tar.gz` and `releases\skinbarrier-<tag>.tar.gz.sha256`, checks the contents, and prints the size and the SHA-256. The plain equivalent without the checks:

```bash
git archive --format=tar.gz -o releases/skinbarrier-v1.0.0-event.tar.gz v1.0.0-event
```

Copy both files to the server through Tailscale (the key path is a placeholder for your own key):

```powershell
scp -i C:\path\to\your\ssh-key releases\skinbarrier-v1.0.0-event.tar.gz releases\skinbarrier-v1.0.0-event.tar.gz.sha256 itbs@100.79.93.11:~/
```

On the server, verify the archive before using it. The output must be `OK`:

```bash
cd ~ && sha256sum -c skinbarrier-v1.0.0-event.tar.gz.sha256
```

## 3. First installation

Docker on this server is a snap. Two consequences, already learned for Tractivity (its decision D124): bind mounts only work from inside the home folder, so the app lives in `/home/itbs/skinbarrier` and not in `/opt`; and `no-new-privileges` makes containers fail to start, so the overlay removes that one option for the app (everything else of the hardening stays).

```bash
mkdir -p /home/itbs/skinbarrier && chmod 700 /home/itbs/skinbarrier
tar -xzf ~/skinbarrier-v1.0.0-event.tar.gz -C /home/itbs/skinbarrier
cd /home/itbs/skinbarrier
```

**Shortcut.** Every Compose command for this app needs the same project name, both Compose files, and the env file. Add this function once to `~/.bashrc`, then run `source ~/.bashrc`:

```bash
sbdc() { (cd /home/itbs/skinbarrier && sudo docker compose -p skinbarrier -f docker-compose.yml -f docker/compose.traefik.yml --env-file .env "$@"); }
```

`sbdc ps` then means `sudo docker compose -p skinbarrier -f docker-compose.yml -f docker/compose.traefik.yml --env-file .env ps`, from any folder. Always use `sbdc` (or the full form) on this server: a plain `docker compose` without the overlay would start the app without its Traefik labels and with `no-new-privileges`. The restore script (`docker/ops/restore.sh`) adds the overlay by itself when the network `app_e2e` exists.

## 4. Environment (`.env`)

The production `.env` is created on the server from `.env.example` and never leaves the server (except the encrypted off-server copy in section 9). Never paste a key or password into a chat, an email, or a ticket.

```bash
cd /home/itbs/skinbarrier
cp .env.example .env
chmod 600 .env
# One random secret per line; run it five times and type each result into .env (next step):
openssl rand -base64 48 | tr -d '\n=/+' | cut -c1-48; echo
nano .env
```

| Variable | First start value |
|---|---|
| `APP_URL` | `https://skinbarrier.regenesis.co.id` (or the subdomain you choose; exact, no trailing slash) |
| `DOMAIN` | `skinbarrier.regenesis.co.id` (must equal the host in `APP_URL`) |
| `APP_SECRET`, `POSTGRES_PASSWORD`, `APP_DB_PASSWORD`, `MIGRATOR_DB_PASSWORD` | four different `openssl` secrets |
| `ADMIN_PASSWORD` | a fifth `openssl` secret (at least 12 characters, or the app refuses to start on https). Store it in the company password manager |
| `APP_PORT` | `3100` (Tractivity uses 3000) |
| `TRUSTED_PROXY` | `caddy` (explained below) |
| `COMPOSE_PROFILES` | empty (no Caddy and no tunnel: the vendor's Traefik is the front door) |
| `AI_PROVIDER` | `mock` (section 11 enables Gemini) |
| `EMAIL_PROVIDER` | `mock` (section 12 enables email) |
| `CONSENT_APPROVED` | `false` until Legal approves |
| `PRIVACY_CONTACT` | `regenesis.co.id` (or the contact approved by Legal) |
| `AI_DAILY_CALL_CAP`, `AI_MONTHLY_BUDGET_USD`, `EMAIL_DAILY_CAP` | see section 13 |

**`TRUSTED_PROXY=caddy` behind Traefik.** In this mode the app takes the client address from the first entry of `X-Forwarded-For` (`src/server/http/clientAddress.ts`) and uses it only for rate limits, as a salted hash. The vendor's Traefik has no `forwardedHeaders.trustedIPs` and no `forwardedHeaders.insecure` on its entrypoints, so it does not trust any `X-Forwarded-*` header sent by a client. Verified on 2026-11-27:

- Traefik entrypoints reference (`doc.traefik.io/traefik/reference/install-configuration/entrypoints/`): `forwardedHeaders.insecure` defaults to `false`, `forwardedHeaders.trustedIPs` has no default, and `forwardedHeaders.notAppendXForwardedFor` defaults to `false`, so the client's remote address is appended. The page does not spell out the untrusted case in prose.
- Traefik source (`pkg/middlewares/forwardedheaders/forwarded_header.go`, master branch): `if !x.insecure && !x.isTrustedIP(r.RemoteAddr) { DeleteXForwardedHeaders(r.Header) }`, and with no trusted IPs configured no address is trusted. A client-supplied `X-Forwarded-For` (also `X-Real-Ip` and the other `X-Forwarded-*` headers) is therefore deleted, and the proxy then appends the real client address.

Result: the first (and only) `X-Forwarded-For` entry the app sees is the real client address, and a client cannot spoof it. If the vendor ever adds `trustedIPs` or a CDN in front of Traefik, review this setting.

**Separate production credentials.** Use a separate Gemini API key for production: in Google Cloud, create a key restricted to the Generative Language API, in the billing-enabled project, and set a budget alert in Cloud Billing. Use a separate password for the production mailbox if the development one was ever typed on another machine. Type both into `.env` on the server with `nano`.

## 5. DNS in cPanel (do this before the first start)

Traefik requests the Let's Encrypt certificate (HTTP challenge on port 80) as soon as the app container with its labels starts. The DNS record must already resolve to this server at that moment, or the first request fails and Traefik retries later.

1. Log in to the company cPanel and open **Domains > Zone Editor**.
2. On the row of `regenesis.co.id`, click **Manage**, then **Add Record** (or **+ Add Record > Add "A" Record**).
3. **Name**: `skinbarrier.regenesis.co.id.` (cPanel completes the domain), **TTL**: `300`, **Type**: `A`, **Record**: `103.168.189.123`. Click **Save Record**.
4. Check propagation from the laptop: `nslookup skinbarrier.regenesis.co.id 8.8.8.8` must answer `103.168.189.123`. From the server: `getent hosts skinbarrier.regenesis.co.id` must print the same address.
5. Only start the app (section 6) when both checks show the address.

If you choose another subdomain, use it in the record, in `DOMAIN`, and in `APP_URL`.

## 6. First start and verification

```bash
sbdc up -d --build          # builds the images; migrate runs the migrations and the seed, then the app starts
sbdc ps                     # db healthy, migrate exited 0, app and backup Up (the app has no Docker healthcheck; use the curl below)
sbdc logs migrate           # db.migrate ok, db.seed ok
curl -s http://127.0.0.1:3100/api/health     # {"status":"ok","db":"ok",...}
```

Read-only checks of the front door:

```bash
curl -sI https://skinbarrier.regenesis.co.id/ | grep -iE 'HTTP/|strict-transport-security|content-security-policy'
curl -sI http://skinbarrier.regenesis.co.id/ | grep -iE 'HTTP/|location'        # 301 or 308 to https
sudo docker logs app-traefik-1 2>&1 | grep -iE 'skinbarrier|acme' | tail -20     # certificate and router messages
echo | openssl s_client -connect skinbarrier.regenesis.co.id:443 -servername skinbarrier.regenesis.co.id 2>/dev/null | openssl x509 -noout -issuer -dates
```

Expected: HTTP 200 with both security headers; the certificate issuer is Let's Encrypt and the dates are current; no `unable to obtain ACME certificate` line for this domain. If the certificate failed because DNS was not ready, fix DNS and run `sbdc up -d --force-recreate app`.

Then open `https://<domain>/` on a tablet and run one full consultation (mock AI, mock email).

## 7. Admin access

There are no user accounts (event edition). The analysis opens at `https://<domain>/` for everyone; the admin pages at `https://<domain>/admin` ask for `ADMIN_PASSWORD`. To change the password, edit `.env` and run `sbdc up -d app`: every open admin session is signed out (D095). The Guardian store list and the DA names are in `src/domain/event.ts`; change them there, then release and update (section 14).

Test the kill switch once before the event: **Admin > Penggunaan AI**, untick **Analisis foto AI aktif**, run a consultation (the photo step is skipped and the result comes from the questionnaire), then tick it again.

## 8. Store tablets

1. Open `https://<domain>` in Chrome and add it to the home screen.
2. Check the tablet's internet connection (the app is online only) and run one test consultation.
3. Allow the camera when asked the first time (requested only at the photo step, after both consents).
4. Give each DA the one-page guide `docs/RUNBOOK_DA.md`.

## 9. Backups and restore

The `backup` service writes a `pg_dump` (custom format) right after it starts and then daily at `BACKUP_HOUR` (default 02:00 Asia/Jakarta) into `./backups`, keeping `BACKUP_KEEP_DAYS` (default 14) days.

**First backup check (once, after the first start):**

```bash
ls -lh /home/itbs/skinbarrier/backups/          # one skinbarrier-YYYYMMDD-HHMMSS.dump from the start
sbdc logs backup | tail -5                      # "backup ok /backups/skinbarrier-..."
```

The next morning, after `BACKUP_HOUR`, run `ls -lh` again: a second dump with that night's time must be there. Tractivity's scheduled backup still needs the same next-morning check.

**Manual backup now:** `sbdc restart backup` (writes one dump at start).

**Weekly off-server copy (laptop).** A backup on the same disk does not help if the disk fails. Once a week, copy the backups and the `.env` to the laptop folder `C:\SecureBackup\skinbarrier`, as for Tractivity. On the server, make a readable copy first (the folder is private to `itbs`):

```bash
sudo tar -czf ~/skinbarrier-offsite.tgz -C /home/itbs/skinbarrier .env backups && sudo chown itbs ~/skinbarrier-offsite.tgz
```

On the laptop:

```powershell
scp -i C:\path\to\your\ssh-key itbs@100.79.93.11:~/skinbarrier-offsite.tgz C:\SecureBackup\skinbarrier\skinbarrier-offsite-$(Get-Date -Format yyyyMMdd).tgz
```

Then delete `~/skinbarrier-offsite.tgz` on the server. The file holds secrets, consultation data, and customer contact data (leads): keep `C:\SecureBackup` on an encrypted disk (BitLocker).

**Restore** (stops the app, restores, re-applies grants and migrations, starts the app with the overlay):

```bash
cd /home/itbs/skinbarrier
sudo bash docker/ops/restore.sh backups/skinbarrier-YYYYMMDD-HHMMSS.dump
```

**Restore drill** (recommended once before the event, then monthly): restore the latest dump into a scratch project and count rows. It never touches the live database.

```bash
cd /home/itbs/skinbarrier
cp .env ~/drill.env && sed -i 's/^APP_PORT=.*/APP_PORT=3190/' ~/drill.env
sudo docker compose -p skinbarrier-drill -f docker-compose.yml --env-file ~/drill.env up -d db
sleep 15
sudo docker compose -p skinbarrier-drill -f docker-compose.yml --env-file ~/drill.env exec -T db pg_restore -U postgres -d skinbarrier --no-owner --role=skinbarrier_migrator < backups/<latest>.dump
sudo docker compose -p skinbarrier-drill -f docker-compose.yml --env-file ~/drill.env exec -T db psql -U postgres -d skinbarrier -c "select count(*) from consultations"
sudo docker compose -p skinbarrier-drill -f docker-compose.yml --env-file ~/drill.env down -v && rm ~/drill.env
```

## 10. Monitoring

- **UptimeRobot:** add an HTTP(S) monitor for `https://<domain>/api/health`, interval 5 minutes, keyword `"ok"` (or status 200), alerts to the on-call person's email and phone.
- `sbdc ps` and `df -h /` once a day during the event.
- Errors of the last hour: `sbdc logs --since 1h app | grep '"level":50'` (JSON logs, no personal data).
- AI use and cost: **Admin > Penggunaan AI**.

## 11. Enabling real photo analysis (Gemini)

1. Use the production key (section 4) in a Google Cloud project **with billing enabled** (paid tier; the free tier allows Google to use the data, which is not acceptable here).
2. In `.env`: `GEMINI_API_KEY=<key>` (typed on the server), `GEMINI_PAID_TIER_CONFIRMED=true`, `AI_PROVIDER=gemini`. Keep `GEMINI_MEDIA_RESOLUTION=HIGH` (D092). Check `GEMINI_MODEL` (default `gemini-3.5-flash-lite`) and `AI_PRICE_INPUT_PER_MTOK_USD` and `AI_PRICE_OUTPUT_PER_MTOK_USD` against the official pricing page. Set the caps from section 13.
3. Apply: `sbdc up -d app` (a restart does not re-read `.env`).
4. Optional single paid check on a photo of a consenting colleague (JPEG, at most 1024 px) copied to `./eval/smoke.jpg`; delete the photo afterwards:

```bash
sbdc --profile tools run --rm tools node_modules/.bin/tsx scripts/ai-smoke.ts --image eval/smoke.jpg --confirm-paid
```

5. Run one consultation with photos; check **Admin > Penggunaan AI** for tokens, latency, and estimated cost. After the first event day, compare that cost with the Google billing page.
6. Kill switch: **Admin > Penggunaan AI > Analisis foto AI aktif** (immediate), or `AI_PROVIDER=mock` and `sbdc up -d app`.
7. When a cap is reached or Gemini fails, the photo step is skipped or the failed photo is left out, and the result comes from the questionnaire; customers never see a technical error (D094).

## 12. Enabling email ("Kirim Analisis ke Email")

The PDF is made in the customer's browser and forwarded by the server. The company mailbox is on the cPanel hosting:

1. cPanel **Email Accounts**: create a dedicated mailbox (for example `skincheck@regenesis.co.id`). **Connect Devices** next to it shows the outgoing server and port under "Secure SSL/TLS Settings".
2. In `.env`: `EMAIL_PROVIDER=smtp`, `SMTP_HOST=<outgoing server>` (usually `mail.regenesis.co.id`, or the hosting server name when its certificate does not cover `mail.`), `SMTP_PORT=465` with `SMTP_SECURE=true` (or 587 with `false`), `SMTP_USER=<full address>`, `SMTP_PASS=<mailbox password>` (typed on the server), `EMAIL_FROM="URIAGE AI-Based Skin Barrier Analysis <skincheck@regenesis.co.id>"`.
3. cPanel **Email Deliverability**: SPF and DKIM must show "Valid", so the PDF does not land in spam.
4. Apply with `sbdc up -d app`, then send one test email:

```bash
sbdc --profile tools run --rm tools node_modules/.bin/tsx scripts/email-test.ts --to you@regenesis.co.id
```

Resend is also supported (`EMAIL_PROVIDER=resend`, `RESEND_API_KEY`, a verified sender domain). The PDF is never stored. The address is kept only in the `leads` table (D115) and is never logged.

## 13. Capacity and caps

One consultation makes 3 AI calls (up to 6 with retakes, `AI_MAX_ATTEMPTS_PER_CONSULTATION`). Measured on 2026-12-03 with prompt `skin_observation.v8` (3 calls, so an estimate): about USD 0.0035 per call, about USD 0.0105 per consultation. The defaults in `.env.example` and `docker-compose.yml` are sized for the four-day event (D122): `AI_DAILY_CALL_CAP=700` (about 233 consultations a day) and `AI_MONTHLY_BUDGET_USD=12`. Used in full, four days cost about USD 9.75 (about IDR 179,000 at IDR 18,366.25 per USD).

A value in the server's `.env` overrides the default in `docker-compose.yml`, so check `.env` and change it there too, then run `sbdc up -d`. Failed calls and retries also count toward the daily cap. The Google account must have enough credit (or active billing) and a request quota at least as high as the cap.

| Consultations a day | `AI_DAILY_CALL_CAP` | AI cost a day (USD) | `AI_MONTHLY_BUDGET_USD` (plus about 15 percent margin) | `EMAIL_DAILY_CAP` |
|---|---|---|---|---|
| 233 (event default) | 700 | 2.44 | 12 for a 4-day event | 300 |
| 300 | 1000 | 3.13 | 110 for 30 days | 300 |
| 500 | 1600 | 5.22 | 180 for 30 days | 500 |
| 1000 | 3200 | 10.44 | 360 for 30 days | 1000 |

- `AI_DAILY_CALL_CAP` = consultations a day times 3, plus about 5 to 10 percent for retakes and retries.
- `AI_MONTHLY_BUDGET_USD` is a soft stop on the estimated cost of the calendar month (Asia/Jakarta); it resets on the 1st. For a short event, size it to the credit, not to 30 days.
- `EMAIL_DAILY_CAP` counts every report email of the day across all customers (`EMAIL_MAX_PER_CONSULTATION`, default 3, is per customer). Keep it below the hosting's sending limit: cPanel hosting usually allows 100 to 500 emails an hour per domain; ask the hosting provider for the exact figure.
- The admin page can lower the AI caps but never raise them above `.env`.
- Per-address limits (`src/server/http/rateLimit.ts`): 60 photo analyses a minute and 150 an hour, 200 new consultations and 60 emails an hour. A whole venue on one Wi-Fi shares these.

## 14. Update and rollback by archive

Build a new archive from a new tag (section 2), copy it, and verify its SHA-256. Then:

```bash
cd /home/itbs/skinbarrier
sbdc restart backup && sleep 20 && ls -lh backups | tail -2     # fresh backup before the update
sudo docker tag skinbarrier:latest skinbarrier:prev
sudo docker tag skinbarrier-tools:latest skinbarrier-tools:prev
tar -xzf ~/skinbarrier-<new-tag>.tar.gz -C /home/itbs/skinbarrier   # never contains .env or backups
sbdc up -d --build                                                 # migrate runs before the new app starts
curl -s http://127.0.0.1:3100/api/health
```

Extracting over the folder keeps `.env` and `backups` untouched. A file deleted in the new release stays on disk unused; that is harmless.

**Rollback:**

```bash
sudo docker tag skinbarrier:prev skinbarrier:latest
sudo docker tag skinbarrier-tools:prev skinbarrier-tools:latest
sbdc up -d --no-build app
```

Migrations only move forward. If the failed update included a new migration that the previous version cannot work with, also restore the backup taken before the update (section 9).

## 15. Retention purge (monthly)

The purge also deletes the customer leads of the purged consultations. Run the dry run first.

```bash
sbdc --profile tools run --rm tools node_modules/.bin/tsx scripts/purge.ts            # dry run: shows counts
sbdc --profile tools run --rm tools node_modules/.bin/tsx scripts/purge.ts --apply    # deletes
```

Cron example in the root crontab (`sudo crontab -e`), 03:00 on the first day of each month. Docker is a snap, so cron needs the full path `/snap/bin/docker`:

```
0 3 1 * * cd /home/itbs/skinbarrier && /snap/bin/docker compose -p skinbarrier -f docker-compose.yml -f docker/compose.traefik.yml --env-file .env --profile tools run --rm tools node_modules/.bin/tsx scripts/purge.ts --apply >> /var/log/skinbarrier-purge.log 2>&1
```

## 16. Operations

| Task | Command |
|---|---|
| Status | `sbdc ps` |
| Logs | `sbdc logs -f app` (JSON, no personal data) |
| Apply a `.env` change | `sbdc up -d app` |
| Change the admin password | Edit `ADMIN_PASSWORD` in `.env`, then `sbdc up -d app` |
| Approve consent after Legal sign-off | If the text changed: update `src/copy/id.ts` with a new `consent.version`, release, update. Then `CONSENT_APPROVED=true` and `sbdc up -d app` |
| Resource use | `sudo docker stats --no-stream` (app about 60 MB at idle, limit 512 MB) |

## 17. Troubleshooting

| Symptom | Check |
|---|---|
| App container does not start, `operation not permitted` | The overlay was not used; always run `sbdc` (section 3) |
| Browser shows a Traefik 404 for the domain | The app container is not on `app_e2e` or has no labels: `sbdc ps`, then `sbdc up -d app` |
| Certificate error in the browser | DNS did not resolve when the app started: check section 5, then `sbdc up -d --force-recreate app` and read the Traefik log |
| `migrate` exits non-zero | `sbdc logs migrate`; a changed consent text without a new version stops the seed on purpose |
| Every write says "Permintaan ditolak demi keamanan" | `APP_URL` must equal the exact public origin the browser uses |
| Everyone shares one rate limit | `TRUSTED_PROXY` must be `caddy` behind Traefik (section 4) |
| App refuses to start: `ADMIN_PASSWORD must be at least 12 characters` | Use a longer admin password (D095) |
| Result says photo analysis is unavailable | Admin > Penggunaan AI: kill switch off, daily cap, or monthly budget reached |
| "Koneksi internet terputus" or "Sebentar, ada kendala" | The tablet lost internet, or the app is not reachable (`/api/health`); fix and tap "Coba Lagi" |
| "Mode simulasi" on the result | `AI_PROVIDER` is still `mock`; enable Gemini (section 11) |
| Email not arriving | `EMAIL_PROVIDER` still `mock`, SPF or DKIM not valid, or the mail is in spam; run the test email and check `sbdc logs app` for `email.failed` |
| `email.failed` with "550 Sender verify failed" | The address in `EMAIL_FROM` has no mailbox. Since D106 the envelope sender is `SMTP_USER`, so this should not recur; best practice is to use the same address in `EMAIL_FROM` and `SMTP_USER` (or create that address as a mailbox in cPanel) |
| A browser shows a broken or partial page (for example only the profile on a result) | `sbdc logs app 2>&1 \| grep client.error`: since D112 the browser reports its errors there with the screen size and the browser name (no personal data). Send the lines to the developer |
| Admin page says it is not enabled | `ADMIN_PASSWORD` is empty in `.env` |
| Camera does not start | The site must be HTTPS; check the browser camera permission |

## Appendix A. Other servers

These front doors stay in `docker-compose.yml` as profiles for a server where ports 80 and 443 are free or a Cloudflare Tunnel is preferred. They are not used on regenesis2. On such a server, omit `-f docker/compose.traefik.yml`.

- **Caddy on this project** (ports 80 and 443 free): `COMPOSE_PROFILES=caddy`, `DOMAIN`, `TRUSTED_PROXY=caddy`, then `docker compose -p skinbarrier --env-file .env up -d`. Caddy (`docker/caddy/Caddyfile`) gets the certificate and overwrites `X-Forwarded-For` with the client address.
- **Cloudflare Tunnel** (no open ports): create a tunnel with a public hostname pointing to `http://app:3000`, set `TUNNEL_TOKEN`, `COMPOSE_PROFILES=tunnel`, `TRUSTED_PROXY=cloudflare`.
- **An existing Caddy of another stack**: connect that Caddy container to `skinbarrier_default` and add a site block that proxies to `skinbarrier-app-1:3000` with `header_up X-Forwarded-For {remote_host}` and `request_body { max_size 20MB }`.
