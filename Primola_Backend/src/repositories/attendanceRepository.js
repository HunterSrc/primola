const db = require('../config/database');

const VALID_STATUSES = new Set(['PLANNED', 'PRESENT', 'ABSENT']);

/**
 * Normalizza status, is_present e canteen_used garantendo gli invarianti:
 * - is_present === (status === 'PRESENT')
 * - se status !== 'PRESENT', canteen_used === false
 */
const normalizeAttendanceState = (record) => {
  const status = VALID_STATUSES.has(record.status)
    ? record.status
    : (record.is_present ? 'PRESENT' : 'PLANNED');
  const isPresent = status === 'PRESENT';
  const canteenUsed = isPresent ? !!record.canteen_used : false;
  return { status, is_present: isPresent, canteen_used: canteenUsed };
};

/**
 * Verifica se il docente ha almeno un turno assegnato nella data indicata.
 */
const hasTeacherShiftOnDate = async (userId, dateStr) => {
  if (!userId || !dateStr) return false;
  const query = `
    SELECT id
    FROM teacher_shifts
    WHERE user_id = $1 AND shift_date = $2
    LIMIT 1;
  `;
  const result = await db.query(query, [userId, dateStr]);
  return result.rows.length > 0;
};

/**
 * Recupera gli studenti registrati in attendances per una specifica data,
 * arricchiti con status 3-stati, allergie, contatto di emergenza, delegati al ritiro,
 * tutor principale e stato pacchetto mensile.
 */
const getExpectedStudents = async (dateStr) => {
  try {
    const query = `
      SELECT 
        s.id AS student_id,
        s.nome AS first_name,
        s.cognome AS last_name,
        s.scuola,
        s.giorni_abbonamento,
        COALESCE(s.allergeni_note, '')             AS allergeni_note,
        COALESCE(s.emergency_contact_name, '')     AS emergency_contact_name,
        COALESCE(s.emergency_contact_phone, '')    AS emergency_contact_phone,
        COALESCE(s.emergency_contact_relation, '') AS emergency_contact_relation,
        a.status,
        COALESCE(a.is_present, false)              AS is_present,
        COALESCE(a.canteen_used, false)            AS canteen_used,
        COALESCE(a.notes, '')                      AS notes,
        (a.id IS NOT NULL)                         AS already_registered,
        t.nome                                     AS tutor_nome,
        t.cognome                                  AS tutor_cognome,
        t.telefono                                 AS main_tutor_phone
      FROM students s
      INNER JOIN attendances a
        ON s.id = a.student_id AND a.date = $1
      LEFT JOIN (
        SELECT DISTINCT ON (student_id) student_id, nome, cognome, telefono
        FROM tutors
        ORDER BY student_id, is_main_contact DESC, created_at ASC
      ) t ON t.student_id = s.id
      ORDER BY s.cognome ASC, s.nome ASC;
    `;

    const result = await db.query(query, [dateStr]);
    const rows = result.rows;
    if (rows.length === 0) return [];

    const studentIds = rows.map(r => r.student_id);
    const [yearStr, monthStr] = dateStr.split('-');
    const year = parseInt(yearStr, 10);
    const month = parseInt(monthStr, 10);
    const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const monthStart = `${yearStr}-${monthStr}-01`;
    const monthEnd = `${yearStr}-${monthStr}-${String(lastDay).padStart(2, '0')}`;

    // Delegati al ritiro per gli studenti del giorno
    const delegatesRes = await db.query(
      `SELECT id, student_id, nome, cognome, relazione, telefono, documento_tipo, documento_numero, note
       FROM student_pickup_delegates
       WHERE student_id = ANY($1)
       ORDER BY cognome ASC, nome ASC`,
      [studentIds]
    );
    const delegatesByStudent = new Map();
    for (const d of delegatesRes.rows) {
      if (!delegatesByStudent.has(d.student_id)) {
        delegatesByStudent.set(d.student_id, []);
      }
      delegatesByStudent.get(d.student_id).push({
        id: d.id,
        nome: d.nome,
        cognome: d.cognome,
        relazione: d.relazione || '',
        telefono: d.telefono || '',
        documento_tipo: d.documento_tipo || '',
        documento_numero: d.documento_numero,
        note: d.note || ''
      });
    }

    // Presenze effettive (PRESENT) nel mese per studente
    const presencesRes = await db.query(
      `SELECT student_id, COUNT(*)::int AS days_present
       FROM attendances
       WHERE student_id = ANY($1)
         AND date >= $2
         AND date <= $3
         AND status = 'PRESENT'
       GROUP BY student_id`,
      [studentIds, monthStart, monthEnd]
    );
    const presentByStudent = new Map();
    for (const p of presencesRes.rows) {
      presentByStudent.set(p.student_id, Number(p.days_present || 0));
    }

    // Giorni coperti da pacchetti mensili per studente
    const coveredRes = await db.query(
      `SELECT student_id, COALESCE(SUM(covered_days), 0)::int AS covered_days
       FROM student_monthly_tariffs
       WHERE student_id = ANY($1) AND year = $2 AND month = $3
       GROUP BY student_id`,
      [studentIds, year, month]
    );
    const coveredByStudent = new Map();
    for (const c of coveredRes.rows) {
      coveredByStudent.set(c.student_id, Number(c.covered_days || 0));
    }

    return rows.map(row => {
      const normalized = normalizeAttendanceState(row);
      const daysPresentMonth = presentByStudent.get(row.student_id) || 0;
      const coveredDaysMonth = coveredByStudent.get(row.student_id) || 0;

      let packageAlertState = 'OK';
      if (coveredDaysMonth > 0 && daysPresentMonth > coveredDaysMonth) {
        packageAlertState = 'OVER_PACKAGE';
      } else if (coveredDaysMonth === 0 && daysPresentMonth > 0) {
        packageAlertState = 'NO_PACKAGE';
      }

      const mainTutorName = [row.tutor_nome, row.tutor_cognome].filter(Boolean).join(' ').trim();

      return {
        student_id: row.student_id,
        first_name: row.first_name,
        last_name: row.last_name,
        scuola: row.scuola,
        giorni_abbonamento: row.giorni_abbonamento,
        status: normalized.status,
        is_present: normalized.is_present,
        canteen_used: normalized.canteen_used,
        notes: row.notes || '',
        already_registered: !!row.already_registered,
        allergeni_note: row.allergeni_note || '',
        emergency_contact: {
          name: row.emergency_contact_name || '',
          phone: row.emergency_contact_phone || '',
          relation: row.emergency_contact_relation || ''
        },
        pickup_delegates: delegatesByStudent.get(row.student_id) || [],
        main_tutor_name: mainTutorName,
        main_tutor_phone: row.main_tutor_phone || null,
        days_present_month: daysPresentMonth,
        covered_days_month: coveredDaysMonth,
        package_alert_state: packageAlertState
      };
    });
  } catch (error) {
    console.error('❌ Errore durante il fetch delle presenze del giorno:', error.message);
    throw error;
  }
};

/**
 * Rimuove definitivamente la presenza registrata di uno studente per una data.
 */
const deleteAttendance = async (studentId, dateStr) => {
  try {
    const query = `
      DELETE FROM attendances
      WHERE student_id = $1 AND date = $2
      RETURNING id;
    `;
    const result = await db.query(query, [studentId, dateStr]);
    if (result.rows && result.rows.length > 0) {
      return result.rows[0];
    }
    return result.rowCount > 0 ? { id: null } : null;
  } catch (error) {
    console.error('❌ Errore durante l\'eliminazione della presenza:', error.message);
    throw error;
  }
};

/**
 * Inserimento massivo e idempotente delle presenze.
 */
const bulkUpsertAttendances = async (attendancesList) => {
  if (!attendancesList || attendancesList.length === 0) return [];

  const results = [];
  const client = await db.getPool().connect();

  try {
    await client.query('BEGIN');

    const upsertQuery = `
      INSERT INTO attendances (student_id, date, status, is_present, canteen_used, notes)
      VALUES ($1, $2, $3, $4, $5, $6)
      ON CONFLICT (student_id, date) 
      DO UPDATE SET 
        status = EXCLUDED.status,
        is_present = EXCLUDED.is_present,
        canteen_used = EXCLUDED.canteen_used,
        notes = EXCLUDED.notes,
        updated_at = NOW()
      RETURNING id, student_id, date, status, is_present, canteen_used, notes;
    `;

    for (const record of attendancesList) {
      const normalized = normalizeAttendanceState(record);
      const res = await client.query(upsertQuery, [
        record.student_id,
        record.date,
        normalized.status,
        normalized.is_present,
        normalized.canteen_used,
        record.notes || ''
      ]);
      results.push(res.rows[0]);
    }

    await client.query('COMMIT');
    return results;
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('❌ Errore durante il bulk upsert delle presenze:', error.message);
    throw error;
  } finally {
    client.release();
  }
};

module.exports = {
  VALID_STATUSES,
  normalizeAttendanceState,
  hasTeacherShiftOnDate,
  getExpectedStudents,
  bulkUpsertAttendances,
  deleteAttendance
};
