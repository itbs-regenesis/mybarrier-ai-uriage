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
# Generate secrets (run four times, paste each into .env):
openssl rand -base64 48 | tr -d '\n=/+' | cut -c1-48
```

Edit `.env`:

| Variable | Value |
|---|---|
| `APP_URL` | `https://<your subdomain>` (exact, no trailing slash) |
| `DOMAIN` | `<your subdomain>` (Caddy only) |
| `APP_SECRET`, `POSTGRES_PASSWORD`, `APP_DB_PASSWORD`, `MIGRATOR_DB_PASSWORD` | four different generated secrets |
| `TRUSTED_PROXY` | `caddy` or `cloudflare` (see step 3) |
| `PRIVACY_CONTACT` | the contact channel approved by Legal |
| `AI_PROVIDER` | keep `mock` for now (step 8 enables Gemini) |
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
		max_size 5MB
	}
	reverse_proxy skinbarrier-app-1:3000 {
		header_up X-Forwarded-For {remote_host}
	}
}
```

Check from outside: `curl -sI https://<subdomain>/masuk` shows `strict-transport-security` and `content-security-policy`.

## 4. First admin, stores, accounts

```bash
# First admin: the password is typed hidden (or set ADMIN_PASSWORD in .env for this one run, then remove it)
docker compose --env-file .env --profile tools run --rm tools node_modules/.bin/tsx scripts/create-admin.ts --username admin --name "Admin Regenesis"

# Store master: put the CSV (name,guardian_name,city[,active]) in ./import/stores.csv
mkdir -p import && cp /path/to/stores.csv import/stores.csv
docker compose --env-file .env --profile tools run --rm tools node_modules/.bin/tsx scripts/import-stores.ts --file import/stores.csv           # dry run
docker compose --env-file .env --profile tools run --rm tools node_modules/.bin/tsx scripts/import-stores.ts --file import/stores.csv --apply   # write
```

Then sign in at `https://<subdomain>/masuk` as admin, open **Admin > Pengguna**, and create one account per DA with their store(s). The fixture stores are only seeded when `SEED_FLAGS=--fixtures` (rehearsal); in production leave `SEED_FLAGS` empty.

## 5. Store tablets

1. Open `https://<subdomain>` in Chrome, sign in as the DA, choose the store (remembered per device).
2. Add to home screen (installs the PWA). Open "Mulai Konsultasi" once while online so the app shell, illustrations, and the face detector are cached for offline use.
3. Allow the camera when asked the first time (it is requested only at the photo step, after consent B).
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
2. In `.env`: `GEMINI_API_KEY=<key>`, `GEMINI_PAID_TIER_CONFIRMED=true`, `AI_PROVIDER=gemini`. Check `GEMINI_MODEL` (default `gemini-3.5-flash-lite`) and the prices `AI_PRICE_INPUT_PER_MTOK_USD` and `AI_PRICE_OUTPUT_PER_MTOK_USD` against the official pricing page. Set `AI_DAILY_CALL_CAP` and `AI_MONTHLY_BUDGET_USD`.
3. Apply: `docker compose --env-file .env up -d app` (a restart does not re-read `.env`).
4. Run one test consultation with photos on a consenting colleague; check **Admin > Penggunaan AI** for tokens, latency, and estimated cost.
5. Kill switch: **Admin > Penggunaan AI > Analisis foto AI aktif** (immediate), or `AI_PROVIDER=mock` plus step 3.
6. Run the evaluation (`eval/README.md`, `docs/EVALUATION.md`) before the pilot to tune thresholds.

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
| Reset an admin password | `docker compose --env-file .env --profile tools run --rm tools node_modules/.bin/tsx scripts/create-admin.ts --username admin --reset` |
| Approve consent after Legal sign-off | Update the text in `src/copy/id.ts` with a new `consent.version` if it changed, deploy, then set `CONSENT_APPROVED=true` and `up -d app` |
| Resource use | `docker stats --no-stream` (app about 60 MB at idle, limit 512 MB) |

## 12. Troubleshooting

| Symptom | Check |
|---|---|
| `migrate` exits non-zero | `docker compose logs migrate`; a changed consent text without a new version stops the seed on purpose |
| Login works but every write says "Permintaan ditolak demi keamanan" | `APP_URL` must equal the exact public origin the browser uses |
| Everyone shares one rate limit | `TRUSTED_PROXY` must match the front door (caddy or cloudflare) |
| Photo option missing | Admin > Penggunaan AI: kill switch off, daily cap, or monthly budget reached; or the device is offline |
| Camera does not start | The site must be HTTPS; check the browser camera permission; the upload fallback still works |
