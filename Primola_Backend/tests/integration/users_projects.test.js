const request = require('supertest');
process.env.USE_MEMORY_DB = 'true';
const db = require('../../src/config/database');
const app = require('../../src/app');
const jwt = require('jsonwebtoken');

describe('Users, Projects & RBAC Integration Tests', () => {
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

  const testEmail = `prof.bianchi.${Date.now()}@primola.it`;
  let createdUserId;
  let createdProjectId;

  beforeAll(async () => {
    process.env.USE_MEMORY_DB = 'true';
    await db.testConnection();
    await db.query("DELETE FROM users WHERE email LIKE 'prof.bianchi.%'");
  });

  describe('User Management & Permissions', () => {
    it('ADMIN should list all users', async () => {
      const res = await request(app)
        .get('/api/users')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data)).toBe(true);
    });

    it('ADMIN should create a user with multiple groups', async () => {
      const res = await request(app)
        .post('/api/users')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          email: testEmail,
          password: 'Password123!',
          first_name: 'Paolo',
          last_name: 'Bianchi',
          phone: '+39 333 1234567',
          groups: ['TEACHER', 'OFFICE']
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.email).toBe(testEmail);
      expect(res.body.data.groups).toContain('TEACHER');
      expect(res.body.data.groups).toContain('OFFICE');
      createdUserId = res.body.data.id;
    });

    it('OFFICE should NOT be able to assign or modify groups', async () => {
      const res = await request(app)
        .put(`/api/users/${createdUserId}`)
        .set('Authorization', `Bearer ${officeToken}`)
        .send({
          first_name: 'Paolo Modificato',
          groups: ['ADMIN']
        });

      expect(res.status).toBe(403);
      expect(res.body.success).toBe(false);
    });

    it('OFFICE can update basic profile of an user without changing groups', async () => {
      const res = await request(app)
        .put(`/api/users/${createdUserId}`)
        .set('Authorization', `Bearer ${officeToken}`)
        .send({
          first_name: 'Paolo Aggiornato',
          phone: '+39 333 9999999'
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.first_name).toBe('Paolo Aggiornato');
    });

    it('non-ADMIN (OFFICE o TEACHER) should NOT be able to change user status', async () => {
      const resOffice = await request(app)
        .patch(`/api/users/${createdUserId}/status`)
        .set('Authorization', `Bearer ${officeToken}`)
        .send({ status: 'APPROVED' });
      expect(resOffice.status).toBe(403);

      const resTeacher = await request(app)
        .patch(`/api/users/${createdUserId}/status`)
        .set('Authorization', `Bearer ${teacherToken}`)
        .send({ status: 'APPROVED' });
      expect(resTeacher.status).toBe(403);
    });

    it('ADMIN should change user status via PATCH /api/users/:id/status', async () => {
      const res = await request(app)
        .patch(`/api/users/${createdUserId}/status`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ status: 'APPROVED' });
      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe('APPROVED');
    });

    it('TEACHER should only see their own profile in list and detail', async () => {
      // TEACHER requesting another user's detail -> 403
      const resOther = await request(app)
        .get(`/api/users/${createdUserId}`)
        .set('Authorization', `Bearer ${teacherToken}`);
      expect(resOther.status).toBe(403);

      // TEACHER requesting list -> returns only self
      const resList = await request(app)
        .get('/api/users')
        .set('Authorization', `Bearer ${teacherToken}`);
      expect(resList.status).toBe(200);
      expect(resList.body.data.length).toBe(0); // teacherToken id non è ancora nel db, ritorna []
    });
  });

  describe('Projects Management & Assignments', () => {
    it('ADMIN can create a project', async () => {
      const res = await request(app)
        .post('/api/projects')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          title: 'Laboratorio Doposcuola Matematica',
          description: 'Attività pomeridiana per medie',
          location: 'Sede Primola Centro'
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.title).toBe('Laboratorio Doposcuola Matematica');
      createdProjectId = res.body.data.id;
    });

    it('ADMIN / OFFICE can assign teacher with rate and hours', async () => {
      const res = await request(app)
        .post(`/api/projects/${createdProjectId}/teachers`)
        .set('Authorization', `Bearer ${officeToken}`)
        .send({
          user_id: createdUserId,
          hourly_rate: 25.50,
          assigned_hours: 40
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Number(res.body.data.hourly_rate)).toBe(25.50);
      expect(Number(res.body.data.assigned_hours)).toBe(40);
    });

    it('ADMIN can view project report including costs and rates', async () => {
      const res = await request(app)
        .get('/api/reports/projects')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.summary.total_projects).toBeGreaterThanOrEqual(1);
      expect(res.body.data.summary.total_cost).toBeGreaterThanOrEqual(1020);
    });

    it('TEACHER is blocked from accessing project report', async () => {
      const res = await request(app)
        .get('/api/reports/projects')
        .set('Authorization', `Bearer ${teacherToken}`);

      expect(res.status).toBe(403);
    });

    it('Review Focus #4: course with end_date === todayStr has is_concluded: false until manually closed via PATCH /api/projects/:id/close', async () => {
      const todayStr = new Date().toISOString().slice(0, 10);
      const [todayY, todayM] = todayStr.split('-').map(Number);

      const createRes = await request(app)
        .post('/api/projects')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          title: 'Corso Scadenza Oggi',
          type: 'CORSO',
          enrollment_fee: 400,
          start_date: todayStr,
          end_date: todayStr
        });
      expect(createRes.status).toBe(201);
      const courseId = createRes.body.data.id;
      expect(createRes.body.data.is_concluded).toBe(false);
      expect(createRes.body.data.is_manually_closed).toBe(false);

      const detailRes = await request(app)
        .get(`/api/projects/${courseId}`)
        .set('Authorization', `Bearer ${officeToken}`);
      expect(detailRes.status).toBe(200);
      expect(detailRes.body.data.is_concluded).toBe(false);

      const listRes = await request(app)
        .get('/api/projects')
        .set('Authorization', `Bearer ${officeToken}`);
      expect(listRes.status).toBe(200);
      const inList = listRes.body.data.find((p) => p.id === courseId);
      expect(inList).toBeDefined();
      expect(inList.is_concluded).toBe(false);

      const concludedBefore = await request(app)
        .get('/api/reports/courses-balance?status=CONCLUDED')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(concludedBefore.status).toBe(200);
      expect(concludedBefore.body.data.courses.some((c) => c.id === courseId)).toBe(false);

      const opBefore = await request(app)
        .get(`/api/reports/operational-monthly?year=${todayY}&month=${todayM}`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(opBefore.status).toBe(200);
      expect(opBefore.body.data.finished_courses_teachers.courses.some((c) => c.project_id === courseId)).toBe(false);

      // Manually close course
      const closeRes = await request(app)
        .patch(`/api/projects/${courseId}/close`)
        .set('Authorization', `Bearer ${officeToken}`)
        .send({ is_manually_closed: true, closed_at: todayStr });
      expect(closeRes.status).toBe(200);
      expect(closeRes.body.data.is_manually_closed).toBe(true);
      expect(closeRes.body.data.is_concluded).toBe(true);
      expect(closeRes.body.data.closed_at).toBe(todayStr);

      const concludedAfter = await request(app)
        .get('/api/reports/courses-balance?status=CONCLUDED')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(concludedAfter.status).toBe(200);
      expect(concludedAfter.body.data.courses.some((c) => c.id === courseId)).toBe(true);
    });

    it('computes course balance from paid installments, course_expenses (€45) and course_teacher_payments (€200) and persists receipt_reference', async () => {
      const courseRes = await request(app)
        .post('/api/projects')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          title: 'Corso Bilancio Test',
          type: 'CORSO',
          enrollment_fee: 400,
          start_date: '2026-10-01',
          end_date: '2026-10-31'
        });
      expect(courseRes.status).toBe(201);
      const courseId = courseRes.body.data.id;

      // Assign teacher (agreed 10h * 25 = 250)
      await request(app)
        .post(`/api/projects/${courseId}/teachers`)
        .set('Authorization', `Bearer ${officeToken}`)
        .send({ user_id: createdUserId, hourly_rate: 25, assigned_hours: 10 });

      // Create course student & enrollment (€400, 1 installment)
      const csRes = await request(app)
        .post('/api/course-students')
        .set('Authorization', `Bearer ${officeToken}`)
        .send({ nome: 'Giulia', cognome: 'Bilancio', possiede_tessera: false });
      expect(csRes.status).toBe(201);
      const csId = csRes.body.data.id;

      const enrRes = await request(app)
        .post('/api/course-enrollments')
        .set('Authorization', `Bearer ${officeToken}`)
        .send({ course_student_id: csId, project_id: courseId, total_amount: 400, installments_count: 1 });
      expect(enrRes.status).toBe(201);
      const instId = enrRes.body.data.enrollment.installments[0].id;

      // Reject invalid payment_method on installment pay
      const badPayRes = await request(app)
        .post(`/api/course-enrollments/installments/${instId}/pay`)
        .set('Authorization', `Bearer ${officeToken}`)
        .send({ paid_at: '2026-10-10', payment_method: 'CRYPTO', receipt_reference: 'RIC-ERR' });
      expect(badPayRes.status).toBe(400);

      // Pay installment with valid payment_method and receipt_reference
      const payRes = await request(app)
        .post(`/api/course-enrollments/installments/${instId}/pay`)
        .set('Authorization', `Bearer ${officeToken}`)
        .send({ paid_at: '2026-10-10', payment_method: 'BONIFICO', receipt_reference: 'RIC-400-OK' });
      expect(payRes.status).toBe(200);
      expect(payRes.body.data.installment.receipt_reference).toBe('RIC-400-OK');

      // Add course expense (€45)
      const expRes = await request(app)
        .post(`/api/projects/${courseId}/expenses`)
        .set('Authorization', `Bearer ${officeToken}`)
        .send({
          expense_date: '2026-10-12',
          category: 'MATERIALI',
          amount: 45,
          description: 'Materiale didattico',
          receipt_reference: 'FAT-45'
        });
      expect(expRes.status).toBe(201);
      expect(expRes.body.data.amount).toBe(45);
      expect(expRes.body.data.receipt_reference).toBe('FAT-45');

      // Reject invalid payment_method on teacher payment
      const badTpRes = await request(app)
        .post(`/api/projects/${courseId}/teacher-payments`)
        .set('Authorization', `Bearer ${officeToken}`)
        .send({
          user_id: createdUserId,
          payment_date: '2026-10-20',
          amount: 200,
          payment_method: 'ASSEGNO'
        });
      expect(badTpRes.status).toBe(400);

      // Add teacher payment (€200)
      const tpRes = await request(app)
        .post(`/api/projects/${courseId}/teacher-payments`)
        .set('Authorization', `Bearer ${officeToken}`)
        .send({
          user_id: createdUserId,
          payment_date: '2026-10-20',
          amount: 200,
          payment_method: 'BONIFICO',
          receipt_reference: 'BON-DOC-200',
          notes: 'Acconto docente'
        });
      expect(tpRes.status).toBe(201);
      expect(tpRes.body.data.amount).toBe(200);
      expect(tpRes.body.data.receipt_reference).toBe('BON-DOC-200');

      // ADMIN views full balance
      const balAdminRes = await request(app)
        .get(`/api/projects/${courseId}/balance`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(balAdminRes.status).toBe(200);
      expect(balAdminRes.body.data.paid_revenues).toBe(400);
      expect(balAdminRes.body.data.total_expenses).toBe(245);
      expect(balAdminRes.body.data.final_balance).toBe(155);

      // OFFICE can read expenses & teacher-payments lists
      const expListRes = await request(app)
        .get(`/api/projects/${courseId}/expenses`)
        .set('Authorization', `Bearer ${officeToken}`);
      expect(expListRes.status).toBe(200);
      expect(expListRes.body.data.length).toBe(1);

      const tpListRes = await request(app)
        .get(`/api/projects/${courseId}/teacher-payments`)
        .set('Authorization', `Bearer ${officeToken}`);
      expect(tpListRes.status).toBe(200);
      expect(tpListRes.body.data.length).toBe(1);

      // Operational monthly report shows both agreed_compensation (250) and paid_compensation (200)
      const opRes = await request(app)
        .get('/api/reports/operational-monthly?year=2026&month=10')
        .set('Authorization', `Bearer ${officeToken}`);
      expect(opRes.status).toBe(200);
      const finishedCourse = opRes.body.data.finished_courses_teachers.courses.find(
        (c) => c.project_id === courseId
      );
      expect(finishedCourse).toBeDefined();
      expect(finishedCourse.agreed_compensation).toBe(250);
      expect(finishedCourse.paid_compensation).toBe(200);
    });

    it('GET /api/projects/:id strips enrollment_fee and teacher financial fields for TEACHER-only users', async () => {
      const adminRes = await request(app)
        .get(`/api/projects/${createdProjectId}`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(adminRes.status).toBe(200);
      expect(adminRes.body.data.enrollment_fee).toBeDefined();

      const teacherRes = await request(app)
        .get(`/api/projects/${createdProjectId}`)
        .set('Authorization', `Bearer ${teacherToken}`);
      expect(teacherRes.status).toBe(200);
      expect(teacherRes.body.data.enrollment_fee).toBeUndefined();
      if (teacherRes.body.data.teachers.length > 0) {
        expect(teacherRes.body.data.teachers[0].hourly_rate).toBeUndefined();
        expect(teacherRes.body.data.teachers[0].assigned_hours).toBeUndefined();
      }
    });
  });

  afterAll(async () => {
    const db = require('../../src/config/database');
    await db.getPool().end();
  });
});
