#!/usr/bin/env bash
# Restores a dump into the running stack: stops the app, restores, re-applies grants and migrations,
# starts the app. Run from the repository root:
#   bash docker/ops/restore.sh backups/skinbarrier-YYYYMMDD-HHMMSS.dump
set -euo pipefail
file="${1:?usage: restore.sh <dump file>}"
[ -f "$file" ] || { echo "no such file: $file"; exit 1; }
dc() { docker compose --env-file .env "$@"; }
dc stop app
dc exec -T db pg_restore -U postgres -d skinbarrier --clean --if-exists --no-owner --role=skinbarrier_migrator < "$file"
dc exec -T db psql -U postgres -d skinbarrier -v ON_ERROR_STOP=1 -c \
  "GRANT USAGE ON SCHEMA public TO skinbarrier_app; GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO skinbarrier_app; GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO skinbarrier_app;"
# Re-applies the narrowing of privileges (append-only audit log, consent evidence) and any newer migration.
dc exec -T db psql -U postgres -d skinbarrier -v ON_ERROR_STOP=1 -f - < db/migrations/0001_privileges.sql || true
dc run --rm migrate
dc up -d app
echo "restore done: $file"
