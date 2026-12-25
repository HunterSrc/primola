const request = require('supertest');
process.env.USE_MEMORY_DB = 'true';
const db = require('../../src/config/database');
const app = require('../../src/app');
const jwt = require('jsonwebtoken');

describe('Payments & Student Monthly Tariffs API Tests', () => {
  let adminToken;
  let teacherToken;
  let studentId;
  let package1Id;
  let packageOneOffId;

  beforeAll(async () => {
    process.env.USE_MEMORY_DB = 'true';
    if (db._resetPool) db._resetPool();
    await db.testConnection();
    process.env.JWT_SECRET = process.env.JWT_SECRET || 'testsecret123';

    adminToken = jwt.sign(
      { id: '11111111-1111-1111-1111-111111111111', role: 'ADMIN', email: 'admin@primola.it' },
      process.env.JWT_SECRET,
      { expiresIn: '1h' }
    );
    teacherToken = jwt.sign(
      { id: '22222222-2222-2222-2222-222222222222', role: 'DOCENTE', email: 'teacher@primola.it' },
      process.env.JWT_SECRET,
      { expiresIn: '1h' }
    );

    // Allinea status = 'PRESENT' sulle righe seed is_present = true di memoryDb
    await db.query(`UPDATE attendances SET status = 'PRESENT' WHERE is_present = true`);

    // Usa Luigi Bianchi (44444444-4444-4444-4444-444444444444) che non ha pacchetti seed in 2026-10
    const stuRes = await db.query(
      `SELECT id FROM students WHERE id = '44444444-4444-4444-4444-444444444444'`
    );
    if (stuRes.rows.length > 0) {
      studentId = stuRes.rows[0].id;
    } else {
      const inserted = await db.query(
        `INSERT INTO students (nome, cognome, data_nascita, luogo_nascita, residenza, scuola)
         VALUES ('Mario', 'Rossi', '2015-05-10', 'Milano', 'Via Roma 1', 'Scuola Elementare Manzoni')
         RETURNING id`
      );
      studentId = inserted.rows[0].id;
    }

    // Recupera pacchetto 1 giorno e una tantum
    const pkgsRes = await db.query('SELECT id, code FROM afterschool_packages');
    const p1 = pkgsRes.rows.find(p => p.code === '1_DAY_WEEK');
    const pOff = pkgsRes.rows.find(p => p.code === 'ONE_OFF');
    package1Id = p1 ? p1.id : '11111111-1111-1111-1111-111111111101';
    packageOneOffId = pOff ? pOff.id : '11111111-1111-1111-1111-111111111106';
  });

  it('rejects access to payments endpoints for non-admin/office users', async () => {
    const res = await request(app)
      .get('/api/payments/monthly?year=2026&month=10')
      .set('Authorization', `Bearer ${teacherToken}`);
    expect(res.status).toBe(403);
  });

  it('GET /api/payments/monthly returns billing structure', async () => {
    const res = await request(app)
      .get('/api/payments/monthly?year=2026&month=10')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.year).toBe(2026);
    expect(res.body.data.month).toBe(10);
    expect(res.body.data.totals).toBeDefined();
    expect(Array.isArray(res.body.data.students)).toBe(true);
  });

  it('POST /api/payments/assign-tariff assigns package to student', async () => {
    const res = await request(app)
      .post('/api/payments/assign-tariff')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        student_id: studentId,
        year: 2026,
        month: 10,
        package_id: package1Id,
        notes: 'Primo pacchetto mensile'
      });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.package_id).toBe(package1Id);
    expect(Number(res.body.data.covered_days)).toBe(4);
    expect(Number(res.body.data.amount_paid)).toBe(48);

    // Assegna anche un secondo pacchetto per lo stesso studente nello stesso mese
    const res2 = await request(app)
      .post('/api/payments/assign-tariff')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        student_id: studentId,
        year: 2026,
        month: 10,
        package_id: packageOneOffId,
        notes: 'Integrazione una tantum'
      });

    expect(res2.status).toBe(201);
    expect(res2.body.success).toBe(true);
    expect(Number(res2.body.data.covered_days)).toBe(1);

    // Verifica nel riepilogo che i pacchetti siano 2 e giorni coperti siano 5 (4 + 1)
    const billingRes = await request(app)
      .get('/api/payments/monthly?year=2026&month=10')
      .set('Authorization', `Bearer ${adminToken}`);

    const stuBilling = billingRes.body.data.students.find(s => s.student_id === studentId);
    expect(stuBilling).toBeDefined();
    expect(stuBilling.assigned_packages.length).toBe(2);
    expect(stuBilling.total_covered_days).toBe(5);
    expect(stuBilling.total_paid_packages).toBe(63); // 48 + 15
  });

  it('calculates extra days when attendances exceed covered days', async () => {
    // Inserisci 7 presenze per questo studente nel mese di ottobre 2026 (copertura = 5)
    for (let day = 1; day <= 7; day++) {
      const dStr = `2026-10-${String(day).padStart(2, '0')}`;
      await db.query(
        `INSERT INTO attendances (student_id, date, is_present, status, canteen_used)
         VALUES ($1, $2, true, 'PRESENT', true)
         ON CONFLICT (student_id, date) DO UPDATE SET is_present = true, status = 'PRESENT', canteen_used = true`,
        [studentId, dStr]
      );
    }

    const billingRes = await request(app)
      .get('/api/payments/monthly?year=2026&month=10')
      .set('Authorization', `Bearer ${adminToken}`);

    const stuBilling = billingRes.body.data.students.find(s => s.student_id === studentId);
    expect(stuBilling.days_present).toBe(7);
    expect(stuBilling.total_covered_days).toBe(5);
    expect(stuBilling.extra_days_count).toBe(2); // 7 - 5 = 2 giorni extra
    expect(stuBilling.extra_days_total).toBe(30); // 2 * 15€ = 30€
    expect(stuBilling.meals_count).toBe(7);
    expect(stuBilling.meals_total).toBe(38.5); // 7 * 5.50€ = 38.5€
  });

  it('POST /api/payments/settle settles extras and meals', async () => {
    const res = await request(app)
      .post('/api/payments/settle')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        student_id: studentId,
        year: 2026,
        month: 10,
        settle_extra: true,
        settle_meals: true,
        notes: 'Saldato tramite bonifico'
      });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.extra_paid).toBe(true);
    expect(res.body.data.meals_paid).toBe(true);

    // Verifica nel prospetto
    const billingRes = await request(app)
      .get('/api/payments/monthly?year=2026&month=10')
      .set('Authorization', `Bearer ${adminToken}`);

    const stuBilling = billingRes.body.data.students.find(s => s.student_id === studentId);
    expect(stuBilling.extra_paid).toBe(true);
    expect(stuBilling.meals_paid).toBe(true);
  });

  it('PUT /api/payments/tariffs/:assignmentId updates notes and omits scheduled_weekdays/start_date', async () => {
    const assignRes = await request(app)
      .post('/api/payments/assign-tariff')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        student_id: studentId,
        year: 2026,
        month: 9,
        package_id: package1Id,
        scheduled_weekdays: [1],
        start_date: '2026-09-01',
        notes: 'Pianificazione iniziale'
      });

    expect(assignRes.status).toBe(201);
    expect(assignRes.body.data.scheduled_weekdays).toBeUndefined();
    expect(assignRes.body.data.start_date).toBeUndefined();
    expect(assignRes.body.data.notes).toBe('Pianificazione iniziale');
    const assignmentId = assignRes.body.data.id;

    const updateRes = await request(app)
      .put(`/api/payments/tariffs/${assignmentId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        notes: 'Note aggiornate'
      });

    expect(updateRes.status).toBe(200);
    expect(updateRes.body.success).toBe(true);
    expect(updateRes.body.data.scheduled_weekdays).toBeUndefined();
    expect(updateRes.body.data.start_date).toBeUndefined();
    expect(updateRes.body.data.notes).toBe('Note aggiornate');

    const billingRes = await request(app)
      .get('/api/payments/monthly?year=2026&month=9')
      .set('Authorization', `Bearer ${adminToken}`);
    const stuBilling = billingRes.body.data.students.find(s => s.student_id === studentId);
    expect(stuBilling.assigned_packages.length).toBeGreaterThan(0);
    expect(stuBilling.assigned_packages[0].scheduled_weekdays).toBeUndefined();
    expect(stuBilling.assigned_packages[0].start_date).toBeUndefined();
  });

  it('GET /api/payments/monthly exposes closures and previous_month_pending for unpaid previous month meals/extras', async () => {
    // In memoryDb seed for 2026-11: Sofia (55555555-...) has 1 meal not settled, Mario (33333333-...) has 2 meals settled
    const decBillingRes = await request(app)
      .get('/api/payments/monthly?year=2026&month=12')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(decBillingRes.status).toBe(200);
    expect(Array.isArray(decBillingRes.body.data.closures)).toBe(true);
    expect(decBillingRes.body.data.closures.some(c => c.date === '2026-12-07')).toBe(true);

    const sofia = decBillingRes.body.data.students.find(
      s => s.student_id === '55555555-5555-5555-5555-555555555555'
    );
    expect(sofia).toBeDefined();
    expect(sofia.previous_month_pending).toBeDefined();
    expect(sofia.previous_month_pending.year).toBe(2026);
    expect(sofia.previous_month_pending.month).toBe(11);
    expect(sofia.previous_month_pending.meals_count).toBe(1);
    expect(sofia.previous_month_pending.meals_paid).toBe(false);
    expect(sofia.previous_month_pending.has_pending).toBe(true);
    expect(sofia.previous_month_pending.total_pending).toBeGreaterThan(0);

    const mario = decBillingRes.body.data.students.find(
      s => s.student_id === '33333333-3333-3333-3333-333333333333'
    );
    expect(mario).toBeDefined();
    expect(mario.previous_month_pending.meals_paid).toBe(true);
    expect(mario.previous_month_pending.has_pending).toBe(false);
    expect(mario.previous_month_pending.total_pending).toBe(0);
  });

  it('assigning a package does not auto-populate attendances or week-summary without explicit attendance rows', async () => {
    const newStuRes = await db.query(
      `INSERT INTO students (nome, cognome, data_nascita, luogo_nascita, residenza, scuola, giorni_abbonamento)
       VALUES ('Chiara', 'Galli', '2016-08-14', 'Bologna', 'Via Zamboni 12', 'Scuola Rodari', '{}')
       RETURNING id`
    );
    const chiaraId = newStuRes.rows[0].id;

    const assignRes = await request(app)
      .post('/api/payments/assign-tariff')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        student_id: chiaraId,
        year: 2026,
        month: 12,
        package_id: package1Id,
        notes: 'Abbonamento 1 giorno/settimana'
      });

    expect(assignRes.status).toBe(201);
    expect(assignRes.body.data.covered_days).toBe(4);
    expect(assignRes.body.data.scheduled_weekdays).toBeUndefined();
    expect(assignRes.body.data.start_date).toBeUndefined();

    const expDec15 = await request(app)
      .get('/api/attendances/expected?date=2026-12-15')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(expDec15.status).toBe(200);
    expect(expDec15.body.data.records.map(s => s.student_id)).not.toContain(chiaraId);

    const week3Res = await request(app)
      .get('/api/afterschool/week-summary?startDate=2026-12-14')
      .set('Authorization', `Bearer ${adminToken}`);
    const dayDec15 = week3Res.body.data.days.find(d => d.date === '2026-12-15');
    expect(dayDec15.students.map(s => s.student_id)).not.toContain(chiaraId);

    // Pulizia dello studente creato nel test
    await db.query('DELETE FROM student_monthly_tariffs WHERE student_id = $1', [chiaraId]);
    await db.query('DELETE FROM students WHERE id = $1', [chiaraId]);
  });

  describe('Cash Ledger (afterschool_payments), Unified Opening Balance, Arrears & Storno', () => {
    let ledgerStudentId;
    let decTariffId;
    let janTariffId;
    let createdMovementId;

    beforeAll(async () => {
      const stuRes = await db.query(
        `INSERT INTO students (nome, cognome, data_nascita, luogo_nascita, residenza, scuola, giorni_abbonamento)
         VALUES ('Luca', 'Neri', '2016-03-10', 'Bologna', 'Via Mazzini 8', 'Scuola Rodari', '{}')
         RETURNING id`
      );
      ledgerStudentId = stuRes.rows[0].id;
    });

    afterAll(async () => {
      await db.query('DELETE FROM afterschool_payments WHERE student_id = $1', [ledgerStudentId]);
      await db.query('DELETE FROM attendances WHERE student_id = $1', [ledgerStudentId]);
      await db.query('DELETE FROM student_monthly_settlements WHERE student_id = $1', [ledgerStudentId]);
      await db.query('DELETE FROM student_monthly_tariffs WHERE student_id = $1', [ledgerStudentId]);
      await db.query('DELETE FROM students WHERE id = $1', [ledgerStudentId]);
    });

    it('assigning a package creates is_paid: false and increases opening_balance.total_due without creating a cash movement', async () => {
      const assignRes = await request(app)
        .post('/api/payments/assign-tariff')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          student_id: ledgerStudentId,
          year: 2026,
          month: 12,
          package_id: package1Id,
          notes: 'Pacchetto dicembre non pagato'
        });

      expect(assignRes.status).toBe(201);
      expect(assignRes.body.data.is_paid).toBe(false);
      expect(assignRes.body.data.paid_at).toBeNull();
      decTariffId = assignRes.body.data.id;

      const billingRes = await request(app)
        .get('/api/payments/monthly?year=2026&month=12')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(billingRes.status).toBe(200);

      const stu = billingRes.body.data.students.find(s => s.student_id === ledgerStudentId);
      expect(stu).toBeDefined();
      expect(Array.isArray(stu.tariffs)).toBe(true);
      expect(stu.tariffs[0].is_paid).toBe(false);
      expect(stu.opening_balance).toBeDefined();
      expect(stu.opening_balance.current_unpaid_packages_total).toBe(48);
      expect(stu.opening_balance.total_due).toBe(48);
      expect(stu.movements).toEqual([]);
    });

    it('attendances with status = PLANNED do NOT generate extra days or meals; only status = PRESENT does', async () => {
      // 2026-11: no package assigned -> covered_days = 0
      // Insert 1 PLANNED with canteen_used = true and 1 PRESENT with canteen_used = true
      await db.query(
        `INSERT INTO attendances (student_id, date, is_present, status, canteen_used)
         VALUES
           ($1, '2026-11-05', false, 'PLANNED', true),
           ($1, '2026-11-06', true, 'PRESENT', true)`,
        [ledgerStudentId]
      );

      const novRes = await request(app)
        .get('/api/payments/monthly?year=2026&month=11')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(novRes.status).toBe(200);

      const stu = novRes.body.data.students.find(s => s.student_id === ledgerStudentId);
      expect(stu.days_present).toBe(1);
      expect(stu.extra_days_count).toBe(1);
      expect(stu.meals_count).toBe(1);
      expect(stu.package_alert_state).toBe('NO_PACKAGE');
    });

    it('GET /api/payments/monthly for January includes unpaid December package AND unpaid November meals in arrears and opening_balance.total_due', async () => {
      // Assign January 2027 package as well
      const janAssign = await request(app)
        .post('/api/payments/assign-tariff')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          student_id: ledgerStudentId,
          year: 2027,
          month: 1,
          package_id: packageOneOffId
        });
      expect(janAssign.status).toBe(201);
      janTariffId = janAssign.body.data.id;

      const janRes = await request(app)
        .get('/api/payments/monthly?year=2027&month=1')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(janRes.status).toBe(200);

      const stu = janRes.body.data.students.find(s => s.student_id === ledgerStudentId);
      expect(stu.arrears).toBeDefined();
      expect(stu.arrears.unpaid_packages.some(p => p.id === decTariffId)).toBe(true);
      const novPeriod = stu.arrears.periods.find(p => p.year === 2026 && p.month === 11);
      expect(novPeriod).toBeDefined();
      expect(novPeriod.extra_days).toBe(1);
      expect(novPeriod.extra_residual).toBe(15);
      expect(novPeriod.meals_count).toBe(1);
      expect(novPeriod.meals_residual).toBe(5.5);
      expect(novPeriod.total_residual).toBe(20.5);

      // Arrears = Dec package (48) + Nov extra+meals (20.5) = 68.5
      expect(stu.arrears.total_arrears).toBe(68.5);
      // Opening balance = Jan unpaid package (15) + arrears (68.5) = 83.5
      expect(stu.opening_balance.current_unpaid_packages_total).toBe(15);
      expect(stu.opening_balance.arrears_total).toBe(68.5);
      expect(stu.opening_balance.total_due).toBe(83.5);
    });

    it('POST /api/payments/collect validates payment_date and payment_method, and settles selected whole items atomically', async () => {
      // Missing payment_date -> 400
      const badDateRes = await request(app)
        .post('/api/payments/collect')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          student_id: ledgerStudentId,
          payment_method: 'BONIFICO',
          tariff_ids: [decTariffId]
        });
      expect(badDateRes.status).toBe(400);
      expect(badDateRes.body.success).toBe(false);

      // Invalid payment_method -> 400
      const badMethodRes = await request(app)
        .post('/api/payments/collect')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          student_id: ledgerStudentId,
          payment_date: '2027-01-05',
          payment_method: 'CRYPTO',
          tariff_ids: [decTariffId]
        });
      expect(badMethodRes.status).toBe(400);
      expect(badMethodRes.body.success).toBe(false);

      // Valid collect: Dec package (48) + Nov meals (5.5) = 53.5
      const collectRes = await request(app)
        .post('/api/payments/collect')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          student_id: ledgerStudentId,
          payment_date: '2027-01-05',
          payment_method: 'BONIFICO',
          receipt_reference: 'RIC-2027-001',
          notes: 'Incasso pacchetto dic + pasti nov',
          tariff_ids: [decTariffId],
          meals_periods: [{ year: 2026, month: 11 }]
        });

      expect(collectRes.status).toBe(201);
      expect(collectRes.body.success).toBe(true);
      expect(collectRes.body.data.payment_method).toBe('BONIFICO');
      expect(collectRes.body.data.receipt_reference).toBe('RIC-2027-001');
      expect(Number(collectRes.body.data.total_amount)).toBe(53.5);
      expect(collectRes.body.data.allocations.length).toBe(2);
      createdMovementId = collectRes.body.data.id;

      // Verify January opening_balance updated: Jan package (15) + Nov extra (15) = 30
      const janAfter = await request(app)
        .get('/api/payments/monthly?year=2027&month=1')
        .set('Authorization', `Bearer ${adminToken}`);
      const stu = janAfter.body.data.students.find(s => s.student_id === ledgerStudentId);
      expect(stu.opening_balance.total_due).toBe(30);
      expect(stu.movements.length).toBe(1);
    });

    it('Review Focus #1: after settling October meals on Nov 4, adding a new PRESENT + canteen_used=true record in October causes 1-meal residual to reappear in November opening_balance', async () => {
      // Seed 2 PRESENT + canteen_used=true meals in October 2026
      await db.query(
        `INSERT INTO attendances (student_id, date, is_present, status, canteen_used)
         VALUES
           ($1, '2026-10-12', true, 'PRESENT', true),
           ($1, '2026-10-14', true, 'PRESENT', true)`,
        [ledgerStudentId]
      );

      // Settle October meals on Nov 4 (2 * 5.5 = 11.00)
      const settleOctRes = await request(app)
        .post('/api/payments/collect')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          student_id: ledgerStudentId,
          payment_date: '2026-11-04',
          payment_method: 'CONTANTI',
          meals_periods: [{ year: 2026, month: 10 }]
        });
      expect(settleOctRes.status).toBe(201);
      expect(Number(settleOctRes.body.data.total_amount)).toBe(11);

      // Check November: October meals residual should be 0
      const novBefore = await request(app)
        .get('/api/payments/monthly?year=2026&month=11')
        .set('Authorization', `Bearer ${adminToken}`);
      const stuBefore = novBefore.body.data.students.find(s => s.student_id === ledgerStudentId);
      const octBefore = stuBefore.arrears.periods.find(p => p.year === 2026 && p.month === 10);
      // Note: extra_days in Oct (2 * 15 = 30) is still unpaid, meals_residual is 0
      expect(octBefore.meals_residual).toBe(0);
      const dueBefore = stuBefore.opening_balance.total_due;

      // Late correction: add 1 more PRESENT + canteen_used=true in October 2026
      await db.query(
        `INSERT INTO attendances (student_id, date, is_present, status, canteen_used)
         VALUES ($1, '2026-10-19', true, 'PRESENT', true)`,
        [ledgerStudentId]
      );

      // Check November again: 1-meal residual (5.50) + 1 extra day (15.00) should reappear in November opening_balance!
      const novAfter = await request(app)
        .get('/api/payments/monthly?year=2026&month=11')
        .set('Authorization', `Bearer ${adminToken}`);
      const stuAfter = novAfter.body.data.students.find(s => s.student_id === ledgerStudentId);
      const octAfter = stuAfter.arrears.periods.find(p => p.year === 2026 && p.month === 10);
      expect(octAfter.meals_residual).toBe(5.5);
      expect(stuAfter.opening_balance.total_due).toBe(Number((dueBefore + 15 + 5.5).toFixed(2)));
    });

    it('DELETE /api/payments/movements/:paymentId reverts is_paid to false on linked tariffs and restores residual balances', async () => {
      const delRes = await request(app)
        .delete(`/api/payments/movements/${createdMovementId}`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(delRes.status).toBe(200);
      expect(delRes.body.success).toBe(true);

      // Verify Dec tariff is back to is_paid: false and Nov meals residual (5.5) is restored
      const janRes = await request(app)
        .get('/api/payments/monthly?year=2027&month=1')
        .set('Authorization', `Bearer ${adminToken}`);
      const stu = janRes.body.data.students.find(s => s.student_id === ledgerStudentId);
      expect(stu.arrears.unpaid_packages.some(p => p.id === decTariffId && p.is_paid === false)).toBe(true);
      const novPeriod = stu.arrears.periods.find(p => p.year === 2026 && p.month === 11);
      expect(novPeriod.meals_residual).toBe(5.5);
    });

    it('POST /api/payments/settle delegates atomically to collectPayment and GET /api/payments/monthly includes package payment metadata and unconfirmed_days', async () => {
      // 1. Verify settle created real afterschool_payments + allocations for studentId in 2026-10
      const octMovements = await db.query(
        `SELECT p.id, p.payment_date, p.payment_method, a.allocation_type, a.ref_year, a.ref_month
         FROM afterschool_payments p
         JOIN afterschool_payment_allocations a ON a.payment_id = p.id
         WHERE p.student_id = $1 AND a.ref_year = 2026 AND a.ref_month = 10`,
        [studentId]
      );
      expect(octMovements.rows.some(r => r.allocation_type === 'EXTRA' && r.payment_method === 'CONTANTI')).toBe(true);
      expect(octMovements.rows.some(r => r.allocation_type === 'MEALS' && r.payment_method === 'CONTANTI')).toBe(true);

      // 2. Invalid payment_method on /settle -> 400
      const badSettle = await request(app)
        .post('/api/payments/settle')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          student_id: studentId,
          year: 2026,
          month: 10,
          settle_extra: true,
          payment_method: 'BITCOIN'
        });
      expect(badSettle.status).toBe(400);

      // 3. Collect decTariffId with BONIFICO and receipt_reference, then verify monthly billing package fields
      const payPkgRes = await request(app)
        .post('/api/payments/collect')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          student_id: ledgerStudentId,
          payment_date: '2026-12-10',
          payment_method: 'BONIFICO',
          receipt_reference: 'BON-DEC-99',
          tariff_ids: [decTariffId]
        });
      expect(payPkgRes.status).toBe(201);

      // 4. Insert a past PLANNED attendance in 2026-11 and verify unconfirmed_days in 2026-12 billing
      await db.query(
        `INSERT INTO attendances (student_id, date, is_present, status, canteen_used)
         VALUES ($1, '2026-11-18', false, 'PLANNED', false)
         ON CONFLICT (student_id, date) DO NOTHING`,
        [ledgerStudentId]
      );

      const decBilling = await request(app)
        .get('/api/payments/monthly?year=2026&month=12')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(decBilling.status).toBe(200);
      expect(Array.isArray(decBilling.body.data.unconfirmed_days)).toBe(true);
      const nov18 = decBilling.body.data.unconfirmed_days.find(d => d.date === '2026-11-18');
      expect(nov18).toBeDefined();
      expect(nov18.count).toBeGreaterThanOrEqual(1);

      const stuDec = decBilling.body.data.students.find(s => s.student_id === ledgerStudentId);
      const paidPkg = stuDec.assigned_packages.find(p => p.id === decTariffId);
      expect(paidPkg).toBeDefined();
      expect(paidPkg.is_paid).toBe(true);
      expect(paidPkg.paid_at).toBe('2026-12-10');
      expect(paidPkg.payment_method).toBe('BONIFICO');
      expect(paidPkg.receipt_reference).toBe('BON-DEC-99');
    });
  });
});
