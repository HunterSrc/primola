#!/bin/bash
set -euo pipefail

# ==============================================================================
# Pulizia Sicura Dati Demo Pre-Go-Live (Regola D10)
# Default: --dry-run (sola lettura). Richiede --execute per applicare modifiche.
# Esegue backup preventivo, verifica esistenza di almeno un ADMIN reale
# (diverso da admin@primola.it) e rimuove solo i record demo espliciti in 1 TX.
# ==============================================================================

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CONTAINER_NAME="${CONTAINER_NAME:-primola_postgres}"
DB_NAME="${DB_NAME:-primola}"
DB_USER="${DB_USER:-postgres}"

MODE="dry-run"
for arg in "$@"; do
  case "${arg}" in
    --dry-run)
      MODE="dry-run"
      ;;
    --execute)
      MODE="execute"
      ;;
    -h|--help)
      echo "Uso: $0 [--dry-run | --execute]"
      echo "  --dry-run   Mostra i record demo che verrebbero rimossi senza modificare il DB (default)"
      echo "  --execute   Esegue backup preventivo e rimuove i dati demo in una singola transazione"
      exit 0
      ;;
    *)
      echo "[ERRORE] Argomento non valido: ${arg}" >&2
      echo "Uso: $0 [--dry-run | --execute]" >&2
      exit 1
      ;;
  esac
done

if ! docker ps --format '{{.Names}}' | grep -q "^${CONTAINER_NAME}$"; then
  echo "[ERRORE] Il container '${CONTAINER_NAME}' non risulta attivo!" >&2
  exit 1
fi

# Controllo preliminare obbligatorio (Review Focus #5):
# Deve esistere almeno 1 utente ADMIN APPROVED reale (via user_groups/groups) diverso da admin@primola.it
REAL_ADMIN_COUNT=$(docker exec "${CONTAINER_NAME}" psql -U "${DB_USER}" -d "${DB_NAME}" -tAc \
  "SELECT COUNT(DISTINCT u.id)
   FROM users u
   JOIN user_groups ug ON ug.user_id = u.id
   JOIN groups g ON g.name = ug.group_name
   WHERE UPPER(g.name) = 'ADMIN'
     AND UPPER(COALESCE(u.status, 'APPROVED')) = 'APPROVED'
     AND LOWER(u.email) <> 'admin@primola.it';" | tr -d '[:space:]')

if ! [[ "${REAL_ADMIN_COUNT}" =~ ^[0-9]+$ ]]; then
  echo "[ERRORE] Impossibile verificare il numero di utenti ADMIN nel database." >&2
  exit 1
fi

if [ "${REAL_ADMIN_COUNT}" -eq 0 ]; then
  echo "[ERRORE] Nessun utente ADMIN reale trovato (escluso 'admin@primola.it')." >&2
  echo "Per evitare di restare bloccati fuori dal sistema, crea prima un utente ADMIN reale" >&2
  echo "dall'interfaccia web (Impostazioni / Utenti) oppure nel DB, poi riesegui questo script." >&2
  exit 1
fi

echo "[INFO] Utenti ADMIN reali rilevati (escluso admin@primola.it): ${REAL_ADMIN_COUNT}"

if [ "${MODE}" = "dry-run" ]; then
  echo "[DRY-RUN] Anteprima record demo che verranno eliminati con --execute:"
  docker exec "${CONTAINER_NAME}" psql -U "${DB_USER}" -d "${DB_NAME}" -c "
SELECT 'user' AS tipo, id::text, email AS dettaglio
FROM users
WHERE LOWER(email) IN ('admin@primola.it', 'staff@primola.it')
UNION ALL
SELECT 'student' AS tipo, id::text, cognome || ' ' || nome AS dettaglio
FROM students
WHERE (LOWER(TRIM(cognome)) = 'rossi' AND LOWER(TRIM(nome)) = 'mario')
   OR (LOWER(TRIM(nome)) = 'rossi' AND LOWER(TRIM(cognome)) = 'mario')
UNION ALL
SELECT 'course_student' AS tipo, id::text, cognome || ' ' || nome AS dettaglio
FROM course_students
WHERE (LOWER(TRIM(cognome)) = 'rossi' AND LOWER(TRIM(nome)) = 'mario')
   OR (LOWER(TRIM(nome)) = 'rossi' AND LOWER(TRIM(cognome)) = 'mario')
UNION ALL
SELECT 'project' AS tipo, id::text, title AS dettaglio
FROM projects
WHERE LOWER(TRIM(title)) IN ('brcciali macrame', 'bracciali macrame', 'brcciali macramè', 'bracciali macramè');
"
  echo "[DRY-RUN] Anteprima telefoni segnaposto ('nn' / 'N/D') da ripulire (course_students/users) e segnalazione tutors:"
  docker exec "${CONTAINER_NAME}" psql -U "${DB_USER}" -d "${DB_NAME}" -c "
SELECT 'course_students_phone_cleanup' AS tipo, id::text, cognome || ' ' || nome || ' (' || COALESCE(telefono, '') || ')' AS dettaglio
FROM course_students
WHERE LOWER(TRIM(COALESCE(telefono, ''))) IN ('nn', 'n/d')
UNION ALL
SELECT 'users_phone_cleanup' AS tipo, id::text, email || ' (' || COALESCE(phone, '') || ')' AS dettaglio
FROM users
WHERE LOWER(TRIM(COALESCE(phone, ''))) IN ('nn', 'n/d')
UNION ALL
SELECT 'tutor_phone_report_only' AS tipo, id::text, cognome || ' ' || nome || ' (' || COALESCE(telefono, '') || ')' AS dettaglio
FROM tutors
WHERE LOWER(TRIM(COALESCE(telefono, ''))) IN ('nn', 'n/d');
"
  echo "[DRY-RUN] Nessuna modifica applicata. Esegui con '--execute' per procedere."
  exit 0
fi

# Modalita --execute: backup preventivo obbligatorio prima di qualsiasi scrittura
echo "[EXECUTE] Avvio backup preventivo obbligatorio prima della pulizia..."
if ! "${SCRIPT_DIR}/backup_daily.sh"; then
  echo "[ERRORE] Backup preventivo fallito! Pulizia annullata, nessuna modifica al DB." >&2
  exit 1
fi

echo "[EXECUTE] Rimozione record demo in una singola transazione SQL..."
docker exec -i "${CONTAINER_NAME}" psql -v ON_ERROR_STOP=1 -U "${DB_USER}" -d "${DB_NAME}" <<'SQL'
BEGIN;

DELETE FROM students
WHERE (LOWER(TRIM(cognome)) = 'rossi' AND LOWER(TRIM(nome)) = 'mario')
   OR (LOWER(TRIM(nome)) = 'rossi' AND LOWER(TRIM(cognome)) = 'mario');

DELETE FROM course_students
WHERE (LOWER(TRIM(cognome)) = 'rossi' AND LOWER(TRIM(nome)) = 'mario')
   OR (LOWER(TRIM(nome)) = 'rossi' AND LOWER(TRIM(cognome)) = 'mario');

DELETE FROM projects
WHERE LOWER(TRIM(title)) IN ('brcciali macrame', 'bracciali macrame', 'brcciali macramè', 'bracciali macramè');

DELETE FROM users
WHERE LOWER(email) IN ('admin@primola.it', 'staff@primola.it');

UPDATE course_students
SET telefono = ''
WHERE LOWER(TRIM(COALESCE(telefono, ''))) IN ('nn', 'n/d');

UPDATE users
SET phone = ''
WHERE LOWER(TRIM(COALESCE(phone, ''))) IN ('nn', 'n/d');

COMMIT;
SQL

echo "[INFO] Verifica eventuali tutor con telefono 'nn' o 'N/D' (solo segnalazione per bonifica manuale):"
docker exec "${CONTAINER_NAME}" psql -U "${DB_USER}" -d "${DB_NAME}" -c "
SELECT id::text, student_id::text, cognome, nome, telefono
FROM tutors
WHERE LOWER(TRIM(COALESCE(telefono, ''))) IN ('nn', 'n/d');
"

echo "[EXECUTE] Pulizia dati demo completata con successo."
