#!/usr/bin/env bash
# Runs once, on the first start of an empty PostgreSQL data volume.
# Creates two roles and the application database:
#   skinbarrier_migrator  owns the database and runs migrations (DDL)
#   skinbarrier_app       used by the running app: data access only, granted by the migrations
# Passwords come from the container environment (docker-compose reads them from .env).
set -euo pipefail

: "${APP_DB_NAME:?APP_DB_NAME is required}"
: "${APP_DB_PASSWORD:?APP_DB_PASSWORD is required}"
: "${MIGRATOR_DB_PASSWORD:?MIGRATOR_DB_PASSWORD is required}"

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname postgres \
  -v app_pw="$APP_DB_PASSWORD" -v mig_pw="$MIGRATOR_DB_PASSWORD" <<'SQL'
CREATE ROLE skinbarrier_migrator LOGIN PASSWORD :'mig_pw';
CREATE ROLE skinbarrier_app LOGIN PASSWORD :'app_pw';
SQL

for db in "$APP_DB_NAME" ${EXTRA_DATABASES:-}; do
  psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname postgres \
    -c "CREATE DATABASE \"$db\" OWNER skinbarrier_migrator ENCODING 'UTF8' TEMPLATE template0;"
  psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$db" <<'SQL'
REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO skinbarrier_app;
ALTER DEFAULT PRIVILEGES FOR ROLE skinbarrier_migrator IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO skinbarrier_app;
ALTER DEFAULT PRIVILEGES FOR ROLE skinbarrier_migrator IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO skinbarrier_app;
SQL
done
