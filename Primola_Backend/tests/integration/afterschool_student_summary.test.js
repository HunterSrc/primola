const request = require('supertest');
process.env.USE_MEMORY_DB = 'true';
const db = require('../../src/config/database');
const app = require('../../src/app');
const jwt = require('jsonwebtoken');

describe('Afterschool Student Summary & PDF Export API', () => {
  const secret = process.env.JWT_SECRET || 'primola_access_secret_fallback';

  const adminToken = jwt.sign(
    { id: '00000000-0000-0000-0000-000000000001', email: 'admin@primola.it', groups: ['ADMIN'] },
    secret
  );
  const officeToken = jwt.sign(
    { id: '00000000-0000-0000-0000-000000000002', email: 'office@primola.it', groups: ['OFFICE'] },
    secret
  );
  const teacherToken = jwt.sign(
    { id: '00000000-0000-0000-0000-000000000003', email: 'teacher@primola.it', groups: ['TEACHER'] },
    secret
  );

  let activeStudentId;
  let emptyStudentId;

  beforeAll(async () => {
    process.env.USE_MEMORY_DB = 'true';
    await db.testConnection();

    const pool = db.getPool();
    const stuRes = await pool.query(
      `INSERT INTO students (nome, cognome, scuola)
       VALUES ('Mario', 'Rossi', 'Scuola Primaria Verdi')
       RETURNING id`
    );
    activeStudentId = stuRes.rows[0].id;

    await pool.query(
      `INSERT INTO tutors (student_id, nome, cognome, telefono, email, is_main_contact)
       VALUES ($1, 'Anna', 'Rossi', '3331112222', 'anna.rossi@example.com', true)`,
      [activeStudentId]
    );

    const emptyRes = await pool.query(
      `INSERT INTO students (nome, cognome, scuola)
       VALUES ('Luca', 'Vuoto', 'Scuola Media Dante')
       RETURNING id`
    );
    emptyStudentId = emptyRes.rows[0].id;

    // Fetch an active 1_DAY_WEEK package + tariff for 2026-12
    const pkgRes = await pool.query(
      `SELECT p.id AS package_id, t.id AS tariff_id, t.price
       FROM afterschool_packages p
       JOIN afterschool_tariffs t ON t.package_id = p.id
       WHERE p.code = '1_DAY_WEEK'
       LIMIT 1`
    );
    const pkg = pkgRes.rows[0];

    // 1 paid package (4 covered days) + 1 unpaid package (4 covered days)
    await pool.query(
      `INSERT INTO student_monthly_tariffs
         (student_id, year, month, package_id, tariff_id, amount_paid, covered_days, is_paid, paid_at)
       VALUES
         ($1, 2026, 12, $2, $3, $4, 4, true, '2026-12-02'),
         ($1, 2026, 12, $2, $3, $4, 4, false, NULL)`,
      [activeStudentId, pkg.package_id, pkg.tariff_id, pkg.price]
    );

    // 9 PRESENT attendances (5 with canteen_used = true) + 1 ABSENT attendance
    const dates = [
      ['2026-12-01', 'PRESENT', true, 'Nota test'],
      ['2026-12-02', 'PRESENT', true, ''],
      ['2026-12-03', 'PRESENT', true, ''],
      ['2026-12-04', 'PRESENT', true, ''],
      ['2026-12-07', 'PRESENT', true, ''],
      ['2026-12-09', 'PRESENT', false, ''],
      ['2026-12-10', 'PRESENT', false, ''],
      ['2026-12-11', 'PRESENT', false, ''],
      ['2026-12-14', 'PRESENT', false, ''],
      ['2026-12-15', 'ABSENT', false, 'Influenza']
    ];
    for (const [date, status, canteenUsed, notes] of dates) {
      await pool.query(
        `INSERT INTO attendances (student_id, date, status, is_present, canteen_used, notes)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [activeStudentId, date, status, status === 'PRESENT', canteenUsed, notes]
      );
    }

    // Partial meal payment (11.00 EUR) allocated to MEALS for 2026-12
    const payRes = await pool.query(
      `INSERT INTO afterschool_payments (student_id, payment_date, total_amount, payment_method, receipt_reference)
       VALUES ($1, '2026-12-10', 11.00, 'CONTANTI', 'RIC-01')
       RETURNING id`,
      [activeStudentId]
    );
    await pool.query(
      `INSERT INTO afterschool_payment_allocations (payment_id, allocation_type, ref_year, ref_month, amount)
       VALUES ($1, 'MEALS', 2026, 12, 11.00)`,
      [payRes.rows[0].id]
    );
  });

  test('requires auth and restricts access to ADMIN/OFFICE', async () => {
    const unauth = await request(app).get(`/api/reports/afterschool-student-summary?student_id=${activeStudentId}&year=2026&month=12`);
    expect(unauth.status).toBe(401);

    const teacher = await request(app)
      .get(`/api/reports/afterschool-student-summary?student_id=${activeStudentId}&year=2026&month=12`)
      .set('Authorization', `Bearer ${teacherToken}`);
    expect(teacher.status).toBe(403);

    const teacherPdf = await request(app)
      .post('/api/reports/afterschool-student-summary/pdf')
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({ student_id: activeStudentId, year: 2026, month: 12 });
    expect(teacherPdf.status).toBe(403);
  });

  test('validates query parameters and returns 404 for unknown student', async () => {
    const bad = await request(app)
      .get('/api/reports/afterschool-student-summary?year=2026&month=13')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(bad.status).toBe(400);

    const notFound = await request(app)
      .get('/api/reports/afterschool-student-summary?student_id=999999&year=2026&month=12')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(notFound.status).toBe(404);
  });

  test('computes paid vs unpaid covered days, extra, absences, and partial meals correctly', async () => {
    const res = await request(app)
      .get(`/api/reports/afterschool-student-summary?student_id=${activeStudentId}&year=2026&month=12`)
      .set('Authorization', `Bearer ${officeToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    const data = res.body.data;

    expect(data.student.first_name).toBe('Mario');
    expect(data.student.main_tutor.full_name).toBe('Anna Rossi');

    expect(data.metrics.paid_covered_days).toBe(4);
    expect(data.metrics.unpaid_covered_days).toBe(4);
    expect(data.metrics.total_covered_days).toBe(8);
    expect(data.metrics.days_present).toBe(9);
    expect(data.metrics.extra_days_count).toBe(1);
    expect(data.metrics.days_absent).toBe(1);
    expect(data.metrics.meals_count).toBe(5);
    expect(data.metrics.meals_paid).toBe(false);
    expect(data.metrics.meals_paid_count).toBeGreaterThanOrEqual(0);
    expect(data.metrics.meals_paid_count).toBeLessThan(5);

    expect(data.financials.meals_allocated).toBe(11);
    expect(data.financials.meals_residual).toBeGreaterThan(0);
    expect(data.assigned_packages).toHaveLength(2);
    expect(data.payments).toHaveLength(1);
    expect(data.daily_attendances).toHaveLength(10);
  });

  test('handles student with zero packages and zero attendances', async () => {
    const res = await request(app)
      .get(`/api/reports/afterschool-student-summary?student_id=${emptyStudentId}&year=2026&month=12`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    const data = res.body.data;
    expect(data.metrics).toEqual({
      paid_covered_days: 0,
      unpaid_covered_days: 0,
      total_covered_days: 0,
      days_present: 0,
      extra_days_count: 0,
      days_absent: 0,
      meals_count: 0,
      meals_paid_count: 0,
      meals_paid: false
    });
    expect(data.assigned_packages).toEqual([]);
    expect(data.payments).toEqual([]);
    expect(data.daily_attendances).toEqual([]);
  });

  test('POST /pdf returns a valid application/pdf binary attachment', async () => {
    const res = await request(app)
      .post('/api/reports/afterschool-student-summary/pdf')
      .set('Authorization', `Bearer ${adminToken}`)
      .buffer(true)
      .parse((response, callback) => {
        const chunks = [];
        response.on('data', (chunk) => chunks.push(chunk));
        response.on('end', () => callback(null, Buffer.concat(chunks)));
      })
      .send({
        student_id: activeStudentId,
        year: 2026,
        month: 12,
        include_amounts: true,
        family_notes: 'Riepilogo mensile inviato dalla segreteria.'
      });

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/application\/pdf/);
    expect(res.headers['content-disposition']).toContain('riepilogo-doposcuola-rossi-mario-2026-12.pdf');
    expect(Buffer.isBuffer(res.body)).toBe(true);
    expect(res.body.slice(0, 5).toString('utf8')).toBe('%PDF-');
  });
});
