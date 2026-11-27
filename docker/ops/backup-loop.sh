#!/usr/bin/env bash
# Runs inside the backup container: one pg_dump (custom format) right after start, then one per day at
# BACKUP_HOUR (Asia/Jakarta), keeping BACKUP_KEEP_DAYS days of dumps in /backups.
set -euo pipefail

dump() {
  local f
  f="/backups/skinbarrier-$(date +%Y%m%d-%H%M%S).dump"
  pg_dump -Fc -f "$f.part" && mv "$f.part" "$f" && echo "backup ok $f"
  find /backups -name 'skinbarrier-*.dump' -mtime "+${BACKUP_KEEP_DAYS:-14}" -delete
}

dump || echo "first backup failed, will retry at the next scheduled hour"
while true; do
  now=$(date +%s)
  today=$(date -d "today ${BACKUP_HOUR:-2}:00" +%s)
  if [ "$today" -gt "$now" ]; then next=$today; else next=$(date -d "tomorrow ${BACKUP_HOUR:-2}:00" +%s); fi
  sleep $((next - now))
  dump || echo "backup failed"
done
