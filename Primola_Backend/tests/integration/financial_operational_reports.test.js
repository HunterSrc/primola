const request = require('supertest');
process.env.USE_MEMORY_DB = 'true';
const db = require('../../src/config/database');
const app = require('../../src/app');
const jwt = require('jsonwebtoken');

describe('Financial & Operational Reports API Tests', () => {
  const secret = process.env.JWT_SECRET || 'primola_access_secret_fallback';

  beforeAll(async () => {
    process.env.USE_MEMORY_DB = 'true';
    await db.testConnection();
  });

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

  describe('System Settings API (/api/settings)', () => {
    it('ADMIN can read system settings', async () => {
      const res = await request(app)
        .get('/api/settings')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.settings).toBeDefined();
      expect(res.body.data.settings.doposcuola_daily_fee).toBeDefined();
    });

    it('OFFICE can read system settings', async () => {
      const res = await request(app)
        .get('/api/settings')
        .set('Authorization', `Bearer ${officeToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it('TEACHER cannot access system settings', async () => {
      const res = await request(app)
        .get('/api/settings')
        .set('Authorization', `Bearer ${teacherToken}`);

      expect(res.status).toBe(403);
    });

    it('ADMIN can update system settings', async () => {
      const res = await request(app)
        .put('/api/settings')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          doposcuola_daily_fee: 14.50,
          meal_fee_student: 6.00
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.settings.doposcuola_daily_fee).toBe(14.50);
      expect(res.body.data.settings.meal_fee_student).toBe(6.00);

      // Aggiorna la tariffa mensa storicizzata a 6.00 per i test del report finanziario
      const mealRes = await request(app)
        .put('/api/afterschool-packages/meal-tariffs/88888888-8888-8888-8888-888888888801')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ price: 6.00 });
      expect(mealRes.status).toBe(200);
    });

    it('OFFICE cannot update system settings', async () => {
      const res = await request(app)
        .put('/api/settings')
        .set('Authorization', `Bearer ${officeToken}`)
        .send({ doposcuola_daily_fee: 20 });

      expect(res.status).toBe(403);
    });
  });

  describe('Financial Monthly Report (/api/reports/financial-monthly)', () => {
    it('ADMIN can retrieve financial monthly report', async () => {
      const res = await request(app)
        .get('/api/reports/financial-monthly?year=2026&month=10')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      const data = res.body.data;
      expect(data.year).toBe(2026);
      expect(data.month).toBe(10);
      expect(data.rates).toBeDefined();
      expect(data.rates.one_off_fee).toBeDefined();
      expect(data.rates.doposcuola_daily_fee).toBe(data.rates.one_off_fee);
      expect(data.rates.meal_fee_student).toBeDefined();
      expect(data.rates.meal_cost_provider).toBeUndefined();
      expect(data.doposcuola).toBeDefined();
      expect(data.doposcuola.revenues).toBeDefined();
      expect(typeof data.doposcuola.revenues.expected).toBe('number');
      expect(typeof data.doposcuola.revenues.actual).toBe('number');
      expect(typeof data.doposcuola.revenues.pending).toBe('number');
      expect(typeof data.doposcuola.revenues.expected_days).toBe('number');
      expect(typeof data.doposcuola.revenues.actual_days).toBe('number');
      expect(data.doposcuola.revenues.expected_meals).toBe(data.doposcuola.revenues.actual_meals);
      expect(data.doposcuola.expenses).toBeDefined();
      expect(data.doposcuola.total_meals).toBeDefined();
      expect(Array.isArray(data.doposcuola.teachers)).toBe(true);
      expect(data.courses).toBeDefined();
      expect(data.courses.revenues).toBeDefined();
      expect(data.courses.expenses).toBeDefined();
      expect(Array.isArray(data.courses.teachers)).toBe(true);
      expect(data.summary).toBeDefined();
    });

    it('calculates package-based expected/actual/pending revenues and excludes holidays & closures in 2026-11 and 2026-12', async () => {
      const novRes = await request(app)
        .get('/api/reports/financial-monthly?year=2026&month=11')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(novRes.status).toBe(200);
      const novData = novRes.body.data;
      // Nel seed di novembre: Mario (200) + Luigi (130) + Sofia (90) + Emma (170) + Leonardo (200) assegnati = 790
      // Pasti: 4 * 6.00 = 24.00. Nessun incasso cash registrato in afterschool_payments nel seed -> actual = 0, pending = 814
      expect(novData.doposcuola.revenues.expected).toBe(814);
      expect(novData.doposcuola.revenues.actual).toBe(0);
      expect(novData.doposcuola.revenues.pending).toBe(814);
      expect(novData.doposcuola.revenues.actual_days).toBe(5);
      expect(novData.doposcuola.revenues.expected_meals).toBe(4);
      expect(novData.doposcuola.revenues.actual_meals).toBe(4);

      // Dicembre 2026: covered_days da student_monthly_tariffs = Mario(20) + Luigi(12) + Sofia(8) + Emma(16) + Leonardo(20) = 76
      const decRes = await request(app)
        .get('/api/reports/financial-monthly?year=2026&month=12')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(decRes.status).toBe(200);
      expect(decRes.body.data.doposcuola.revenues.expected_days).toBe(76);
    });

    it('Daily & Monthly Reports exclude holidays/closures and read covered_days from student_monthly_tariffs (D2, D5)', async () => {
      const dailyNormal = await request(app)
        .get('/api/reports/attendances?date=2026-11-16')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(dailyNormal.status).toBe(200);
      // 2026-11-16 ha 3 righe in attendances (Mario, Luigi, Emma)
      expect(dailyNormal.body.data.statistics.totalExpected).toBe(3);

      const dailyHoliday = await request(app)
        .get('/api/reports/attendances?date=2026-12-25')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(dailyHoliday.status).toBe(200);
      expect(dailyHoliday.body.data.statistics.totalExpected).toBe(0);

      const dailyClosure = await request(app)
        .get('/api/reports/attendances?date=2026-12-07')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(dailyClosure.status).toBe(200);
      expect(dailyClosure.body.data.statistics.totalExpected).toBe(0);

      const monthlyRes = await request(app)
        .get('/api/reports/monthly?year=2026&month=11')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(monthlyRes.status).toBe(200);
      const mario = monthlyRes.body.data.studentsSummary.find(s => s.student_id === '33333333-3333-3333-3333-333333333333');
      expect(mario).toBeDefined();
      expect(mario.presenze_pagate).toBe(20);
      expect(mario.covered_days).toBe(20);
      expect(mario.eccedenza).toBe(0);
    });

    it('OFFICE is forbidden from financial monthly report', async () => {
      const res = await request(app)
        .get('/api/reports/financial-monthly?year=2026&month=10')
        .set('Authorization', `Bearer ${officeToken}`);

      expect(res.status).toBe(403);
    });

    it('TEACHER is forbidden from financial monthly report', async () => {
      const res = await request(app)
        .get('/api/reports/financial-monthly?year=2026&month=10')
        .set('Authorization', `Bearer ${teacherToken}`);

      expect(res.status).toBe(403);
    });
  });

  describe('Operational Monthly Report (/api/reports/operational-monthly)', () => {
    it('ADMIN and OFFICE can retrieve operational monthly report', async () => {
      const resAdmin = await request(app)
        .get('/api/reports/operational-monthly?year=2026&month=10')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(resAdmin.status).toBe(200);
      expect(resAdmin.body.success).toBe(true);
      const data = resAdmin.body.data;
      expect(Array.isArray(data.students_meals)).toBe(true);
      expect(data.afterschool_teachers).toBeDefined();
      expect(Array.isArray(data.afterschool_teachers.teachers)).toBe(true);
      expect(data.finished_courses_teachers).toBeDefined();
      expect(Array.isArray(data.finished_courses_teachers.courses)).toBe(true);

      const resOffice = await request(app)
        .get('/api/reports/operational-monthly?year=2026&month=10')
        .set('Authorization', `Bearer ${officeToken}`);

      expect(resOffice.status).toBe(200);
      expect(resOffice.body.success).toBe(true);
    });

    it('TEACHER is forbidden from operational monthly report', async () => {
      const res = await request(app)
        .get('/api/reports/operational-monthly?year=2026&month=10')
        .set('Authorization', `Bearer ${teacherToken}`);

      expect(res.status).toBe(403);
    });
  });

  describe('Afterschool Expenses API (/api/afterschool/expenses)', () => {
    let createdExpenseId = null;

    it('TEACHER is forbidden from creating or reading afterschool expenses', async () => {
      const getRes = await request(app)
        .get('/api/afterschool/expenses?year=2026&month=10')
        .set('Authorization', `Bearer ${teacherToken}`);
      expect(getRes.status).toBe(403);

      const postRes = await request(app)
        .post('/api/afterschool/expenses')
        .set('Authorization', `Bearer ${teacherToken}`)
        .send({
          expense_date: '2026-10-15',
          category: 'MENSA',
          amount: 120.50,
          description: 'Fattura mensa'
        });
      expect(postRes.status).toBe(403);
    });

    it('ADMIN and OFFICE can create, list, update, and delete afterschool expenses (MENSA & ALTRO)', async () => {
      // 1. Create MENSA expense
      const createRes = await request(app)
        .post('/api/afterschool/expenses')
        .set('Authorization', `Bearer ${officeToken}`)
        .send({
          expense_date: '2026-10-14',
          category: 'MENSA',
          amount: 240.00,
          description: 'Fattura catering ottobre'
        });

      expect(createRes.status).toBe(201);
      expect(createRes.body.success).toBe(true);
      expect(createRes.body.data.category).toBe('MENSA');
      expect(createRes.body.data.amount).toBe(240);
      expect(createRes.body.data.expense_date).toBe('2026-10-14');
      createdExpenseId = createRes.body.data.id;

      // 2. List expenses for 2026-10
      const listRes = await request(app)
        .get('/api/afterschool/expenses?year=2026&month=10')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(listRes.status).toBe(200);
      expect(listRes.body.data.summary.total_mensa).toBeGreaterThanOrEqual(240);
      expect(listRes.body.data.expenses.some(e => e.id === createdExpenseId)).toBe(true);

      // 3. Update expense to ALTRO and change amount
      const updateRes = await request(app)
        .put(`/api/afterschool/expenses/${createdExpenseId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          category: 'ALTRO',
          amount: 85.50,
          description: 'Materiale didattico doposcuola'
        });

      expect(updateRes.status).toBe(200);
      expect(updateRes.body.data.category).toBe('ALTRO');
      expect(updateRes.body.data.amount).toBe(85.5);

      // 4. Verify operational-monthly report includes afterschool_expenses
      const opRes = await request(app)
        .get('/api/reports/operational-monthly?year=2026&month=10')
        .set('Authorization', `Bearer ${officeToken}`);

      expect(opRes.status).toBe(200);
      expect(opRes.body.data.afterschool_expenses).toBeDefined();
      expect(opRes.body.data.afterschool_expenses.summary.total_altro).toBeGreaterThanOrEqual(85.5);

      // 4b. Verify financial-monthly report uses total expenses and no meal_cost_provider
      const finRes = await request(app)
        .get('/api/reports/financial-monthly?year=2026&month=10')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(finRes.status).toBe(200);
      expect(finRes.body.data.rates.meal_cost_provider).toBeUndefined();
      expect(finRes.body.data.doposcuola.expenses.actual_other_expenses).toBeGreaterThanOrEqual(85.5);

      // 5. Delete expense
      const delRes = await request(app)
        .delete(`/api/afterschool/expenses/${createdExpenseId}`)
        .set('Authorization', `Bearer ${officeToken}`);

      expect(delRes.status).toBe(200);
      expect(delRes.body.success).toBe(true);
    });
  });

  describe('Cash-Basis Financial Monthly Report, Courses Balance & Status=PRESENT Filtering', () => {
    it('counts Nov package + Oct meals paid on 2026-11-05 in Nov actual (not Oct), while unpaid Nov package is 0 in actual and in pending', async () => {
      // Create 2 isolated students for 2027-10 / 2027-11 so seed data doesn't interfere
      const s1Res = await request(app)
        .post('/api/students')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          student: {
            first_name: 'Cash',
            last_name: 'Paid',
            data_nascita: '2016-05-10',
            emergency_contact_name: 'Nonna Paid',
            emergency_contact_phone: '3339998877'
          },
          tutors: [{ first_name: 'Anna', last_name: 'Paid', phone: '3331112233', is_main_contact: true }]
        });
      expect(s1Res.status).toBe(201);
      const s1Id = s1Res.body.data.student_id;

      const s2Res = await request(app)
        .post('/api/students')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          student: {
            first_name: 'Cash',
            last_name: 'Unpaid',
            data_nascita: '2016-05-11',
            emergency_contact_name: 'Nonna Unpaid',
            emergency_contact_phone: '3339998878'
          },
          tutors: [{ first_name: 'Luca', last_name: 'Unpaid', phone: '3334445566', is_main_contact: true }]
        });
      expect(s2Res.status).toBe(201);
      const s2Id = s2Res.body.data.student_id;

      // Record 1 PRESENT + canteen_used=true for s1 on 2027-10-15 (October meal = €6.00)
      await db.query(
        `INSERT INTO attendances (student_id, date, is_present, status, canteen_used)
         VALUES ($1, '2027-10-15', true, 'PRESENT', true)`,
        [s1Id]
      );

      // Assign November 2027 package to s1 (€90) and s2 (€48)
      const pkg1Res = await request(app)
        .post('/api/payments/assign-tariff')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          student_id: s1Id,
          year: 2027,
          month: 11,
          package_id: '11111111-1111-1111-1111-111111111102',
          tariff_id: '22222222-2222-2222-2222-222222222202',
          amount_paid: 90,
          covered_days: 8
        });
      expect(pkg1Res.status).toBe(201);
      const s1TariffId = pkg1Res.body.data.id;

      const pkg2Res = await request(app)
        .post('/api/payments/assign-tariff')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          student_id: s2Id,
          year: 2027,
          month: 11,
          package_id: '11111111-1111-1111-1111-111111111101',
          tariff_id: '22222222-2222-2222-2222-222222222201',
          amount_paid: 48,
          covered_days: 4
        });
      expect(pkg2Res.status).toBe(201);

      // Collect s1's November package (€90) + October meal (€6) on 2027-11-05
      const collectRes = await request(app)
        .post('/api/payments/collect')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          student_id: s1Id,
          payment_date: '2027-11-05',
          payment_method: 'BONIFICO',
          tariff_ids: [s1TariffId],
          meals_periods: [{ year: 2027, month: 10 }]
        });
      expect(collectRes.status).toBe(201);

      // October 2027 financial report: actual MUST be 0 (paid on 2027-11-05)
      const octFin = await request(app)
        .get('/api/reports/financial-monthly?year=2027&month=10')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(octFin.status).toBe(200);
      expect(octFin.body.data.doposcuola.revenues.actual).toBe(0);

      // November 2027 financial report: actual MUST be 96 (90 Nov package + 6 Oct meals paid on 2027-11-05),
      // while s2's unpaid Nov package (€48) contributes 0 to actual and appears in pending (48)
      const novFin = await request(app)
        .get('/api/reports/financial-monthly?year=2027&month=11')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(novFin.status).toBe(200);
      expect(novFin.body.data.doposcuola.revenues.actual).toBe(96);
      expect(novFin.body.data.doposcuola.revenues.pending).toBe(48);
      expect(novFin.body.data.summary.total_actual_revenues).toBe(96);
      expect(Array.isArray(novFin.body.data.courses_balance)).toBe(true);

      // Dedicated GET /api/reports/courses-balance
      const cbRes = await request(app)
        .get('/api/reports/courses-balance?status=ALL')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(cbRes.status).toBe(200);
      expect(Array.isArray(cbRes.body.data.courses)).toBe(true);

      const cbOffice = await request(app)
        .get('/api/reports/courses-balance?status=ALL')
        .set('Authorization', `Bearer ${officeToken}`);
      expect(cbOffice.status).toBe(403);
    });

    it('getDailyReport, getMensaReport and getMonthlyReport count ONLY status = PRESENT (and meals only when PRESENT + canteen_used)', async () => {
      const sRes = await request(app)
        .post('/api/students')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          student: {
            first_name: 'Status',
            last_name: 'Filter',
            data_nascita: '2016-05-12',
            emergency_contact_name: 'Nonna Filter',
            emergency_contact_phone: '3339998879'
          },
          tutors: [{ first_name: 'Marco', last_name: 'Filter', phone: '3337778899', is_main_contact: true }]
        });
      expect(sRes.status).toBe(201);
      const sId = sRes.body.data.student_id;

      // Insert 1 PLANNED (even with is_present=true, canteen_used=true) and 1 ABSENT and 1 PRESENT on 2028-02-10..12
      await db.query(
        `INSERT INTO attendances (student_id, date, is_present, status, canteen_used)
         VALUES
           ($1, '2028-02-10', true, 'PLANNED', true),
           ($1, '2028-02-11', false, 'ABSENT', true),
           ($1, '2028-02-12', true, 'PRESENT', true)`,
        [sId]
      );

      const dailyPlanned = await request(app)
        .get('/api/reports/attendances?date=2028-02-10')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(dailyPlanned.status).toBe(200);
      expect(dailyPlanned.body.data.statistics.present).toBe(0);

      const dailyPresent = await request(app)
        .get('/api/reports/attendances?date=2028-02-12')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(dailyPresent.status).toBe(200);
      expect(dailyPresent.body.data.statistics.present).toBe(1);

      const mensaRes = await request(app)
        .get('/api/reports/mensa?year=2028&month=2')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(mensaRes.status).toBe(200);
      expect(mensaRes.body.data.deliveredTotal).toBe(1);

      const monthlyRes = await request(app)
        .get('/api/reports/monthly?year=2028&month=2')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(monthlyRes.status).toBe(200);
      expect(monthlyRes.body.data.summary.totalPresent).toBe(1);
      expect(monthlyRes.body.data.summary.totalUnjustifiedAbsent).toBe(1);
      expect(monthlyRes.body.data.summary.totalMeals).toBe(1);
    });
  });
});
