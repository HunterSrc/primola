#!/bin/bash
set -euo pipefail

# ==============================================================================
# Verifica Non-Distruttiva Restore PostgreSQL Primola
# Ripristina l'ultimo backup (o il file passato come argomento) in un DB
# temporaneo 'primola_restore_test', verifica i conteggi tabelle e lo elimina.
# ==============================================================================

BACKUP_DIR="${BACKUP_DIR:-/srv/backup-app}"
CONTAINER_NAME="${CONTAINER_NAME:-primola_postgres}"
DB_NAME="${DB_NAME:-primola}"
DB_USER="${DB_USER:-postgres}"
RESTORE_DB="primola_restore_test"
TEMP_UPLOADS_DIR=""

if [ -n "${1:-}" ]; then
  BACKUP_FILE="$1"
else
  BACKUP_FILE=$(find "${BACKUP_DIR}" -type f -name "${DB_NAME}_*.sql.gz" 2>/dev/null | sort -r | head -n 1 || true)
fi

if [ -n "${2:-}" ]; then
  UPLOADS_BACKUP_FILE="$2"
else
  UPLOADS_BACKUP_FILE=$(find "${BACKUP_DIR}" -type f -name "uploads_*.tar.gz" 2>/dev/null | sort -r | head -n 1 || true)
fi

if [ -z "${BACKUP_FILE}" ] || [ ! -f "${BACKUP_FILE}" ]; then
  echo "[ERRORE] Nessun file di backup .sql.gz trovato (BACKUP_DIR='${BACKUP_DIR}')." >&2
  exit 1
fi

if ! docker ps --format '{{.Names}}' | grep -q "^${CONTAINER_NAME}$"; then
  echo "[ERRORE] Il container '${CONTAINER_NAME}' non risulta attivo!" >&2
  exit 1
fi

cleanup() {
  echo "[$(date '+%Y-%m-%d %H:%M:%S')] Pulizia database temporaneo '${RESTORE_DB}'..."
  docker exec "${CONTAINER_NAME}" psql -U "${DB_USER}" -d postgres \
    -c "DROP DATABASE IF EXISTS ${RESTORE_DB} WITH (FORCE);" >/dev/null 2>&1 || true
  if [ -n "${TEMP_UPLOADS_DIR}" ] && [ -d "${TEMP_UPLOADS_DIR}" ]; then
    rm -rf "${TEMP_UPLOADS_DIR}"
  fi
}
trap cleanup EXIT

echo "[$(date '+%Y-%m-%d %H:%M:%S')] Verifica restore non-distruttivo da: ${BACKUP_FILE}"

docker exec "${CONTAINER_NAME}" psql -U "${DB_USER}" -d postgres \
  -c "DROP DATABASE IF EXISTS ${RESTORE_DB} WITH (FORCE);" >/dev/null
docker exec "${CONTAINER_NAME}" psql -U "${DB_USER}" -d postgres \
  -c "CREATE DATABASE ${RESTORE_DB};" >/dev/null

gunzip -c "${BACKUP_FILE}" | docker exec -i "${CONTAINER_NAME}" \
  psql -v ON_ERROR_STOP=1 -U "${DB_USER}" -d "${RESTORE_DB}" >/dev/null

echo "[$(date '+%Y-%m-%d %H:%M:%S')] Conteggio righe nel DB temporaneo '${RESTORE_DB}':"
docker exec "${CONTAINER_NAME}" psql -U "${DB_USER}" -d "${RESTORE_DB}" -c "
SELECT 'users' AS tabella, COUNT(*) AS righe FROM users
UNION ALL
SELECT 'students', COUNT(*) FROM students
UNION ALL
SELECT 'attendances', COUNT(*) FROM attendances
UNION ALL
SELECT 'afterschool_payments', COUNT(*) FROM afterschool_payments
UNION ALL
SELECT 'projects', COUNT(*) FROM projects
UNION ALL
SELECT 'audit_logs', COUNT(*) FROM audit_logs
UNION ALL
SELECT 'board_messages', COUNT(*) FROM board_messages
ORDER BY tabella;
"

# Verifica integrita ed estrazione archivio uploads_*.tar.gz (se presente)
if [ -n "${UPLOADS_BACKUP_FILE}" ] && [ -f "${UPLOADS_BACKUP_FILE}" ]; then
  echo "[$(date '+%Y-%m-%d %H:%M:%S')] Verifica integrita ed estrazione archivio uploads: ${UPLOADS_BACKUP_FILE}"
  tar -tzf "${UPLOADS_BACKUP_FILE}" >/dev/null
  TEMP_UPLOADS_DIR=$(mktemp -d)
  tar -xzf "${UPLOADS_BACKUP_FILE}" -C "${TEMP_UPLOADS_DIR}"
  EXTRACTED_COUNT=$(find "${TEMP_UPLOADS_DIR}" -type f | wc -l | tr -d '[:space:]')
  echo "[$(date '+%Y-%m-%d %H:%M:%S')] Archivio uploads verificato (${EXTRACTED_COUNT} file estratti correttamente)."
else
  echo "[AVVISO] Nessun archivio uploads_*.tar.gz trovato in '${BACKUP_DIR}': verifica uploads saltata." >&2
fi

echo "[$(date '+%Y-%m-%d %H:%M:%S')] Verifica restore completata con successo!"
