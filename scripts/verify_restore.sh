#!/bin/bash
set -euo pipefail

# ==============================================================================
# Verifica Non-Distruttiva Restore PostgreSQL Primola
# Ripristina l'ultimo backup (o il file passato come argomento) in un DB
# temporaneo 'primola_restore_test', verifica i conteggi tabelle e lo elimina.
# ==============================================================================

BACKUP_DIR="${BACKUP_DIR:-/var/backups/primola}"
CONTAINER_NAME="${CONTAINER_NAME:-primola_postgres}"
DB_NAME="${DB_NAME:-primola}"
DB_USER="${DB_USER:-postgres}"
RESTORE_DB="primola_restore_test"

if [ -n "${1:-}" ]; then
  BACKUP_FILE="$1"
else
  BACKUP_FILE=$(find "${BACKUP_DIR}" -type f -name "${DB_NAME}_*.sql.gz" 2>/dev/null | sort -r | head -n 1 || true)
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
ORDER BY tabella;
"

echo "[$(date '+%Y-%m-%d %H:%M:%S')] Verifica restore completata con successo!"
