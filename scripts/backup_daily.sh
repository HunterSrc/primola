#!/bin/bash
set -euo pipefail

# ==============================================================================
# Backup Giornaliero Primola: PostgreSQL + Volume PDF Consensi + Copy Google Drive
# Retention locale: 14 giornalieri + 12 mensili (il 1° del mese)
# Sync opzionale su Google Drive via rclone copy (con verifica remote crypt)
# ==============================================================================

BACKUP_DIR="${BACKUP_DIR:-/srv/backup-app}"
CONTAINER_NAME="${CONTAINER_NAME:-primola_postgres}"
DB_NAME="${DB_NAME:-primola}"
DB_USER="${DB_USER:-postgres}"
UPLOADS_VOLUME="${UPLOADS_VOLUME:-primola_uploads}"
RCLONE_REMOTE="${RCLONE_REMOTE:-}"
REQUIRE_RCLONE_CRYPT="${REQUIRE_RCLONE_CRYPT:-true}"

DAILY_DIR="${BACKUP_DIR}/daily"
MONTHLY_DIR="${BACKUP_DIR}/monthly"
TIMESTAMP=$(date +"%Y%m%d_%H%M%S")
DAY_OF_MONTH=$(date +"%d")

DB_BACKUP_FILE="${DAILY_DIR}/${DB_NAME}_${TIMESTAMP}.sql.gz"
UPLOADS_BACKUP_FILE="${DAILY_DIR}/uploads_${TIMESTAMP}.tar.gz"

mkdir -p "${DAILY_DIR}" "${MONTHLY_DIR}"

echo "[$(date '+%Y-%m-%d %H:%M:%S')] Avvio backup giornaliero Primola..."

if ! docker ps --format '{{.Names}}' | grep -q "^${CONTAINER_NAME}$"; then
  echo "[ERRORE] Il container '${CONTAINER_NAME}' non risulta attivo!" >&2
  exit 1
fi

# 1. Dump compresso PostgreSQL (senza -t per compatibilita cron)
echo "[$(date '+%Y-%m-%d %H:%M:%S')] Dump database '${DB_NAME}'..."
docker exec "${CONTAINER_NAME}" pg_dump -U "${DB_USER}" "${DB_NAME}" | gzip -9 > "${DB_BACKUP_FILE}"

if [ ! -s "${DB_BACKUP_FILE}" ]; then
  echo "[ERRORE] Il file di dump DB '${DB_BACKUP_FILE}' risulta vuoto!" >&2
  exit 1
fi
echo "[$(date '+%Y-%m-%d %H:%M:%S')] DB salvato: ${DB_BACKUP_FILE} ($(du -h "${DB_BACKUP_FILE}" | cut -f1))"

# 2. Archivio volume upload (PDF consensi)
CREATED_UPLOADS=false
if docker volume inspect "${UPLOADS_VOLUME}" >/dev/null 2>&1; then
  echo "[$(date '+%Y-%m-%d %H:%M:%S')] Archivio volume '${UPLOADS_VOLUME}'..."
  docker run --rm \
    -v "${UPLOADS_VOLUME}:/data:ro" \
    -v "${DAILY_DIR}:/backup" \
    alpine tar czf "/backup/uploads_${TIMESTAMP}.tar.gz" -C /data .
  CREATED_UPLOADS=true
  echo "[$(date '+%Y-%m-%d %H:%M:%S')] Uploads salvati: ${UPLOADS_BACKUP_FILE} ($(du -h "${UPLOADS_BACKUP_FILE}" | cut -f1))"
else
  echo "[AVVISO] Volume '${UPLOADS_VOLUME}' non trovato: archivio uploads saltato." >&2
fi

# 3. Copia mensile il 1° giorno del mese
if [ "${DAY_OF_MONTH}" = "01" ]; then
  echo "[$(date '+%Y-%m-%d %H:%M:%S')] Primo del mese: copia in '${MONTHLY_DIR}'..."
  cp "${DB_BACKUP_FILE}" "${MONTHLY_DIR}/"
  if [ "${CREATED_UPLOADS}" = true ]; then
    cp "${UPLOADS_BACKUP_FILE}" "${MONTHLY_DIR}/"
  fi
fi

# 4. Retention locale: 14 giorni per daily, 365 giorni (12 mesi) per monthly
echo "[$(date '+%Y-%m-%d %H:%M:%S')] Applicazione retention locale (14 daily / 12 monthly)..."
find "${DAILY_DIR}" -type f \( -name "${DB_NAME}_*.sql.gz" -o -name "uploads_*.tar.gz" \) -mtime +14 -delete
find "${MONTHLY_DIR}" -type f \( -name "${DB_NAME}_*.sql.gz" -o -name "uploads_*.tar.gz" \) -mtime +365 -delete

# 5. Copia opzionale su Google Drive via rclone (mai rclone sync)
if [ -n "${RCLONE_REMOTE}" ]; then
  if ! command -v rclone >/dev/null 2>&1; then
    echo "[ERRORE] RCLONE_REMOTE='${RCLONE_REMOTE}' configurato ma 'rclone' non e installato!" >&2
    exit 1
  fi
  if [ "${REQUIRE_RCLONE_CRYPT}" = "true" ]; then
    REMOTE_NAME="${RCLONE_REMOTE%%:*}"
    if ! rclone config show "${REMOTE_NAME}" 2>/dev/null | grep -qiE '^\s*type\s*=\s*crypt\b'; then
      echo "[ERRORE] Il remote rclone '${REMOTE_NAME}' non e di tipo 'crypt' (REQUIRE_RCLONE_CRYPT=true)!" >&2
      echo "Configura un remote cifrato rclone crypt oppure imposta REQUIRE_RCLONE_CRYPT=false solo per test locali." >&2
      exit 1
    fi
  fi
  echo "[$(date '+%Y-%m-%d %H:%M:%S')] Copia rclone verso '${RCLONE_REMOTE}/daily'..."
  if ! rclone copy "${DAILY_DIR}" "${RCLONE_REMOTE}/daily" --log-level ERROR; then
    echo "[ERRORE] Copia rclone (daily) fallita verso '${RCLONE_REMOTE}/daily'!" >&2
    exit 1
  fi
  if [ "${DAY_OF_MONTH}" = "01" ]; then
    echo "[$(date '+%Y-%m-%d %H:%M:%S')] Copia rclone verso '${RCLONE_REMOTE}/monthly'..."
    if ! rclone copy "${MONTHLY_DIR}" "${RCLONE_REMOTE}/monthly" --log-level ERROR; then
      echo "[ERRORE] Copia rclone (monthly) fallita verso '${RCLONE_REMOTE}/monthly'!" >&2
      exit 1
    fi
  fi
  echo "[$(date '+%Y-%m-%d %H:%M:%S')] Copia rclone completata."
else
  echo "[$(date '+%Y-%m-%d %H:%M:%S')] RCLONE_REMOTE non impostato: copia Google Drive saltata."
fi

echo "[$(date '+%Y-%m-%d %H:%M:%S')] Backup giornaliero completato con successo."
