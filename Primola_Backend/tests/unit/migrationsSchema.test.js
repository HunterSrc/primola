const { createMemoryPostgres } = require('../../src/config/memoryDb');

describe('Migrations 016 & 017 Schema Compatibility in memoryDb', () => {
  let pool;

  beforeAll(() => {
    pool = createMemoryPostgres();
  });

  it('should expose all new tables from migrations 016 and 017', async () => {
    const tables = [
      'afterschool_payments',
      'afterschool_payment_allocations',
      'course_expenses',
      'course_teacher_payments',
      'student_pickup_delegates',
      'student_consents'
    ];

    for (const table of tables) {
      const res = await pool.query(`SELECT COUNT(*)::int AS cnt FROM ${table}`);
      expect(res.rows[0].cnt).toBeGreaterThanOrEqual(0);
    }
  });

  it('should expose new columns and defaults on student_monthly_tariffs, course_installments, and projects (016)', async () => {
    const studentRes = await pool.query('SELECT id FROM students LIMIT 1');
    const pkgRes = await pool.query('SELECT id FROM afterschool_packages LIMIT 1');
    const tariffRes = await pool.query('SELECT id FROM afterschool_tariffs LIMIT 1');

    const insertedTariff = await pool.query(
      `INSERT INTO student_monthly_tariffs (student_id, year, month, package_id, tariff_id, amount_paid, covered_days)
       VALUES ($1, 2027, 1, $2, $3, 90.00, 8)
       RETURNING is_paid, paid_at`,
      [studentRes.rows[0].id, pkgRes.rows[0].id, tariffRes.rows[0].id]
    );
    expect(insertedTariff.rows[0].is_paid).toBe(false);
    expect(insertedTariff.rows[0].paid_at).toBeNull();

    const projInsert = await pool.query(
      `INSERT INTO projects (title, type) VALUES ('Test Corso 016', 'CORSO') RETURNING id, is_manually_closed, closed_at`
    );
    expect(projInsert.rows[0].is_manually_closed).toBe(false);
    expect(projInsert.rows[0].closed_at).toBeNull();

    const ciCheck = await pool.query(
      `SELECT column_name FROM information_schema.columns WHERE table_name = 'course_installments' AND column_name = 'receipt_reference'`
    );
    expect(ciCheck.rows).toHaveLength(1);
  });

  it('should expose new columns and defaults on students, course_students, and attendances (017)', async () => {
    const studentInsert = await pool.query(
      `INSERT INTO students (nome, cognome, data_nascita, luogo_nascita, residenza, scuola)
       VALUES ('Test', 'Minore', '2016-05-01', 'Bologna', 'Via Roma 1', 'Rodari')
       RETURNING id, possiede_tessera, numero_tessera_arci, anno_tessera_arci, data_scadenza_tessera, emergency_contact_name, emergency_contact_phone, emergency_contact_relation`
    );
    const s = studentInsert.rows[0];
    expect(s.possiede_tessera).toBe(false);
    expect(s.numero_tessera_arci).toBe('');
    expect(s.anno_tessera_arci).toBe('');
    expect(s.data_scadenza_tessera).toBeNull();
    expect(s.emergency_contact_name).toBe('');
    expect(s.emergency_contact_phone).toBe('');
    expect(s.emergency_contact_relation).toBe('');

    const attendanceInsert = await pool.query(
      `INSERT INTO attendances (student_id, date, is_present, canteen_used)
       VALUES ($1, '2027-01-15', false, false)
       RETURNING status`,
      [s.id]
    );
    expect(attendanceInsert.rows[0].status).toBe('PLANNED');

    const csCheck = await pool.query(
      `SELECT column_name FROM information_schema.columns WHERE table_name = 'course_students' AND column_name IN ('numero_tessera_arci', 'anno_tessera_arci')`
    );
    expect(csCheck.rows).toHaveLength(2);
  });

  it('should enforce CHECK constraints on attendances.status, afterschool_payment_allocations, course_expenses, and student_consents', async () => {
    const studentRes = await pool.query('SELECT id FROM students LIMIT 1');
    const studentId = studentRes.rows[0].id;

    await expect(
      pool.query(
        `INSERT INTO attendances (student_id, date, status) VALUES ($1, '2027-01-16', 'INVALID')`,
        [studentId]
      )
    ).rejects.toThrow();

    await expect(
      pool.query(
        `INSERT INTO student_consents (student_id, consent_type, is_signed) VALUES ($1, 'INVALID_TYPE', true)`,
        [studentId]
      )
    ).rejects.toThrow();

    const projRes = await pool.query('SELECT id FROM projects LIMIT 1');
    await expect(
      pool.query(
        `INSERT INTO course_expenses (project_id, expense_date, category, amount) VALUES ($1, '2027-01-10', 'INVALID_CAT', 10.00)`,
        [projRes.rows[0].id]
      )
    ).rejects.toThrow();
  });

  it('should expose all new tables, columns, and preloaded closures from migration 018', async () => {
    const tables018 = ['audit_logs', 'board_messages', 'board_message_reads'];
    for (const table of tables018) {
      const res = await pool.query(`SELECT COUNT(*)::int AS cnt FROM ${table}`);
      expect(res.rows[0].cnt).toBeGreaterThanOrEqual(0);
    }

    const expenseCols = await pool.query(
      `SELECT column_name FROM information_schema.columns WHERE table_name = 'afterschool_expenses' AND column_name = 'receipt_reference'`
    );
    expect(expenseCols.rows).toHaveLength(1);

    const userCols = await pool.query(
      `SELECT column_name FROM information_schema.columns WHERE table_name = 'users' AND column_name IN ('password_reset_requested_at', 'must_change_password')`
    );
    expect(userCols.rows).toHaveLength(2);

    const userInsert = await pool.query(
      `INSERT INTO users (email, password_hash, nome, cognome, role, status)
       VALUES ('disabled.test@primola.it', 'hash', 'Disabled', 'User', 'TEACHER', 'DISABLED')
       RETURNING status, must_change_password, password_reset_requested_at`
    );
    expect(userInsert.rows[0].status).toBe('DISABLED');
    expect(userInsert.rows[0].must_change_password).toBe(false);
    expect(userInsert.rows[0].password_reset_requested_at).toBeNull();

    await expect(
      pool.query(
        `INSERT INTO users (email, password_hash, nome, status) VALUES ('bad.status@primola.it', 'hash', 'Bad', 'UNKNOWN')`
      )
    ).rejects.toThrow();

    await expect(
      pool.query(
        `INSERT INTO board_messages (target_scope, title, body) VALUES ('INVALID_SCOPE', 'T', 'B')`
      )
    ).rejects.toThrow();

    await expect(
      pool.query(
        `INSERT INTO board_messages (target_scope, title, body, workflow_status) VALUES ('ALL_STAFF', 'T', 'B', 'INVALID_STATUS')`
      )
    ).rejects.toThrow();

    const closures = await pool.query(
      `SELECT date AS d FROM closure_days WHERE date IN ('2026-12-23', '2026-12-25', '2027-01-05', '2027-03-29', '2027-03-30') ORDER BY date`
    );
    const dates = closures.rows.map((r) => new Date(r.d).toISOString().slice(0, 10));
    expect(dates).toEqual(['2026-12-23', '2027-01-05', '2027-03-30']);
  });

  it('should expose indirizzo_residenza and luogo_residenza columns with empty defaults on students (019)', async () => {
    const res = await pool.query(
      `INSERT INTO students (nome, cognome, data_nascita, luogo_nascita, residenza, scuola)
       VALUES ('Luca', 'Verdi', '2016-03-10', 'Imola', 'N/D', 'Orsini')
       RETURNING indirizzo_residenza, luogo_residenza`
    );
    expect(res.rows[0].indirizzo_residenza).toBe('');
    expect(res.rows[0].luogo_residenza).toBe('');
  });
});
