#!/usr/bin/env sh
set -eu

BACKUP_DIR="${BACKUP_DIR:-./backups}"
KEEP_DAYS="${KEEP_DAYS:-30}"
STAMP="$(date -u +"%Y%m%dT%H%M%SZ")"
OUT_FILE="${BACKUP_DIR}/evolve-${STAMP}.json"

mkdir -p "$BACKUP_DIR"

echo "[backup] Exporting SQLite clinic data to ${OUT_FILE}..."
docker compose exec -T api node server/cli.js backup > "$OUT_FILE"

if [ ! -s "$OUT_FILE" ]; then
  echo "[backup] ERROR: Backup file is empty, removing." >&2
  rm -f "$OUT_FILE"
  exit 1
fi

find "$BACKUP_DIR" -name "evolve-*.json" -type f -mtime +"$KEEP_DAYS" -delete
echo "[backup] Done: ${OUT_FILE}"
