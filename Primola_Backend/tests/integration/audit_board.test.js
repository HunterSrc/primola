const request = require('supertest');
process.env.USE_MEMORY_DB = 'true';
const db = require('../../src/config/database');
const app = require('../../src/app');

describe('Audit Logs & Board Communications Integration Tests', () => {
  let adminToken;
  let officeToken;
  let teacher1Token; // Marco Neri (00000000-0000-0000-0000-000000000011) - shifts: 2026-11-16, 18, 20
  let teacher2Token; // Giulia Moretti (00000000-0000-0000-0000-000000000012) - shifts: 2026-11-17, 19

  const teacher1Id = '00000000-0000-0000-0000-000000000011';
  const teacher2Id = '00000000-0000-0000-0000-000000000012';

  beforeAll(async () => {
    process.env.USE_MEMORY_DB = 'true';
    await db.testConnection();

    const adminLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@primola.it', password: 'AdminPrimola2026!' });
    adminToken = adminLogin.body.data.accessToken;

    const officeLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'office@primola.it', password: 'AdminPrimola2026!' });
    officeToken = officeLogin.body.data.accessToken;

    const t1Login = await request(app)
      .post('/api/auth/login')
      .send({ email: 'teacher@primola.it', password: 'AdminPrimola2026!' });
    teacher1Token = t1Login.body.data.accessToken;

    const t2Login = await request(app)
      .post('/api/auth/login')
      .send({ email: 'giulia.docente@primola.it', password: 'AdminPrimola2026!' });
    teacher2Token = t2Login.body.data.accessToken;
  });

  describe('Audit Logs (/api/audit-logs)', () => {
    let createdStudentId;
    let createdDelegateId;

    it('dovrebbe negare accesso a /api/audit-logs a utenti non autenticati (401) e non ADMIN (403)', async () => {
      const noAuth = await request(app).get('/api/audit-logs');
      expect(noAuth.status).toBe(401);

      const officeRes = await request(app)
        .get('/api/audit-logs')
        .set('Authorization', `Bearer ${officeToken}`);
      expect(officeRes.status).toBe(403);

      const teacherRes = await request(app)
        .get('/api/audit-logs')
        .set('Authorization', `Bearer ${teacher1Token}`);
      expect(teacherRes.status).toBe(403);
    });

    it('dovrebbe registrare audit log su studenti, delegati e consensi e consentire filtro per entityType/limit', async () => {
      const studentRes = await request(app)
        .post('/api/students')
        .set('Authorization', `Bearer ${officeToken}`)
        .send({
          student: {
            first_name: 'Audit',
            last_name: 'Studente',
            giorni_abbonamento: [1, 3],
            pasti_settimanali: 1
          },
          tutors: [
            { first_name: 'Luca', last_name: 'Studente', phone: '3331122334' }
          ]
        });
      expect(studentRes.status).toBe(201);
      createdStudentId = studentRes.body.data.student_id || studentRes.body.data.id;

      const delegateRes = await request(app)
        .post(`/api/students/${createdStudentId}/delegates`)
        .set('Authorization', `Bearer ${officeToken}`)
        .send({
          nome: 'Anna',
          cognome: 'Bianchi',
          documento_numero: 'CI123456'
        });
      expect(delegateRes.status).toBe(201);
      createdDelegateId = delegateRes.body.data.id;

      const consentRes = await request(app)
        .post(`/api/students/${createdStudentId}/consents/PRIVACY`)
        .set('Authorization', `Bearer ${officeToken}`)
        .send({ is_signed: true, notes: 'Firmato in sede' });
      expect(consentRes.status).toBe(200);

      const delDelegateRes = await request(app)
        .delete(`/api/students/${createdStudentId}/delegates/${createdDelegateId}`)
        .set('Authorization', `Bearer ${officeToken}`);
      expect(delDelegateRes.status).toBe(200);

      const today = new Date().toISOString().slice(0, 10);
      const auditStudentRes = await request(app)
        .get(`/api/audit-logs?entityType=STUDENT&from=${today}&to=${today}&limit=10`)
        .set('Authorization', `Bearer ${adminToken}`);

      expect(auditStudentRes.status).toBe(200);
      expect(auditStudentRes.body.success).toBe(true);
      expect(auditStudentRes.body.data.some(l => l.entity_id === createdStudentId && l.action === 'CREATE')).toBe(true);

      const auditDelegateRes = await request(app)
        .get('/api/audit-logs?entityType=DELEGATE')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(auditDelegateRes.status).toBe(200);
      expect(auditDelegateRes.body.data.some(l => l.entity_id === createdDelegateId && l.action === 'CREATE')).toBe(true);
      expect(auditDelegateRes.body.data.some(l => l.entity_id === createdDelegateId && l.action === 'DELETE')).toBe(true);

      const auditConsentRes = await request(app)
        .get('/api/audit-logs?entityType=CONSENT')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(auditConsentRes.status).toBe(200);
      expect(auditConsentRes.body.data.some(l => l.action === 'UPSERT' && l.details && l.details.student_id === createdStudentId)).toBe(true);
    });
  });

  describe('Board Communications (/api/board)', () => {
    let msgAllStaffId;
    let msgOfficeOnlyId;
    let msgSingleTeacher1Id;
    let msgShiftT1Id;
    let msgShiftT2Id;
    let msgTeacher1ToOfficeId;

    beforeAll(async () => {
      await db.query('DELETE FROM board_message_reads');
      await db.query('DELETE FROM board_messages');
    });

    it('TEACHER può inviare solo a OFFICE_ONLY con stato DA_GESTIRE', async () => {
      const forbiddenScope = await request(app)
        .post('/api/board')
        .set('Authorization', `Bearer ${teacher1Token}`)
        .send({
          target_scope: 'ALL_STAFF',
          title: 'Test non consentito',
          body: 'Non dovrebbe passare'
        });
      expect(forbiddenScope.status).toBe(403);

      const forbiddenStatus = await request(app)
        .post('/api/board')
        .set('Authorization', `Bearer ${teacher1Token}`)
        .send({
          target_scope: 'OFFICE_ONLY',
          workflow_status: 'INFO',
          title: 'Stato non consentito',
          body: 'Solo DA_GESTIRE per docente'
        });
      expect(forbiddenStatus.status).toBe(403);

      const okRes = await request(app)
        .post('/api/board')
        .set('Authorization', `Bearer ${teacher1Token}`)
        .send({
          target_scope: 'OFFICE_ONLY',
          title: 'Segnalazione aula',
          body: 'Manca gesso in aula 2'
        });
      expect(okRes.status).toBe(201);
      expect(okRes.body.data.target_scope).toBe('OFFICE_ONLY');
      expect(okRes.body.data.workflow_status).toBe('DA_GESTIRE');
      msgTeacher1ToOfficeId = okRes.body.data.id;
    });

    it('ADMIN e OFFICE possono creare messaggi per tutti gli scope previsti', async () => {
      const r1 = await request(app)
        .post('/api/board')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          target_scope: 'ALL_STAFF',
          workflow_status: 'INFO',
          title: 'Avviso generale',
          body: 'Riunione venerdì alle 18:00'
        });
      expect(r1.status).toBe(201);
      msgAllStaffId = r1.body.data.id;

      const r2 = await request(app)
        .post('/api/board')
        .set('Authorization', `Bearer ${officeToken}`)
        .send({
          target_scope: 'OFFICE_ONLY',
          workflow_status: 'DA_GESTIRE',
          title: 'Nota segreteria',
          body: 'Verificare pagamenti mensa'
        });
      expect(r2.status).toBe(201);
      msgOfficeOnlyId = r2.body.data.id;

      const r3 = await request(app)
        .post('/api/board')
        .set('Authorization', `Bearer ${officeToken}`)
        .send({
          target_scope: 'SINGLE_USER',
          target_user_id: teacher1Id,
          workflow_status: 'DA_GESTIRE',
          title: 'Per Marco',
          body: 'Consegna registro firmato'
        });
      expect(r3.status).toBe(201);
      msgSingleTeacher1Id = r3.body.data.id;

      // Turno di teacher1 (2026-11-16)
      const r4 = await request(app)
        .post('/api/board')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          target_scope: 'SHIFT_DATE',
          target_shift_date: '2026-11-16',
          workflow_status: 'INFO',
          title: 'Turno 16 novembre',
          body: 'Uscita anticipata classe 3B'
        });
      expect(r4.status).toBe(201);
      msgShiftT1Id = r4.body.data.id;

      // Turno di teacher2 (2026-11-17)
      const r5 = await request(app)
        .post('/api/board')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          target_scope: 'SHIFT_DATE',
          target_shift_date: '2026-11-17',
          workflow_status: 'INFO',
          title: 'Turno 17 novembre',
          body: 'Messaggio solo per turno del 17'
        });
      expect(r5.status).toBe(201);
      msgShiftT2Id = r5.body.data.id;
    });

    it('GET /api/board applica correttamente il filtro RBAC', async () => {
      // ADMIN vede tutti i 6 messaggi
      const adminList = await request(app)
        .get('/api/board')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(adminList.status).toBe(200);
      expect(adminList.body.data.length).toBe(6);

      // TEACHER1 (Marco) vede: proprio messaggio + ALL_STAFF + SINGLE_USER(self) + SHIFT_DATE(2026-11-16) = 4
      const t1List = await request(app)
        .get('/api/board')
        .set('Authorization', `Bearer ${teacher1Token}`);
      expect(t1List.status).toBe(200);
      const t1Ids = t1List.body.data.map(m => m.id);
      expect(t1Ids).toContain(msgTeacher1ToOfficeId);
      expect(t1Ids).toContain(msgAllStaffId);
      expect(t1Ids).toContain(msgSingleTeacher1Id);
      expect(t1Ids).toContain(msgShiftT1Id);
      expect(t1Ids).not.toContain(msgOfficeOnlyId);
      expect(t1Ids).not.toContain(msgShiftT2Id);

      // TEACHER2 (Giulia) vede: ALL_STAFF + SHIFT_DATE(2026-11-17) = 2
      const t2List = await request(app)
        .get('/api/board')
        .set('Authorization', `Bearer ${teacher2Token}`);
      expect(t2List.status).toBe(200);
      const t2Ids = t2List.body.data.map(m => m.id);
      expect(t2Ids).toContain(msgAllStaffId);
      expect(t2Ids).toContain(msgShiftT2Id);
      expect(t2Ids).not.toContain(msgSingleTeacher1Id);
      expect(t2Ids).not.toContain(msgShiftT1Id);
    });

    it('GET /api/board/unread-summary, POST /:id/read e PATCH /:id/status aggiornano conteggi e stato', async () => {
      // Prima della lettura: teacher1 ha 3 messaggi non letti (quelli non creati da lui) e 2 DA_GESTIRE (proprio + SINGLE_USER)
      const summaryBefore = await request(app)
        .get('/api/board/unread-summary')
        .set('Authorization', `Bearer ${teacher1Token}`);
      expect(summaryBefore.status).toBe(200);
      expect(summaryBefore.body.data.unread_count).toBe(3);
      expect(summaryBefore.body.data.to_handle_count).toBe(2);

      // Teacher1 non può segnare come letto un messaggio non visibile
      const forbiddenRead = await request(app)
        .post(`/api/board/${msgOfficeOnlyId}/read`)
        .set('Authorization', `Bearer ${teacher1Token}`);
      expect(forbiddenRead.status).toBe(403);

      // Teacher1 segna come letto msgAllStaffId
      const readRes = await request(app)
        .post(`/api/board/${msgAllStaffId}/read`)
        .set('Authorization', `Bearer ${teacher1Token}`);
      expect(readRes.status).toBe(200);

      // Filtro unreadOnly=true ora esclude msgAllStaffId
      const unreadList = await request(app)
        .get('/api/board?unreadOnly=true')
        .set('Authorization', `Bearer ${teacher1Token}`);
      expect(unreadList.status).toBe(200);
      expect(unreadList.body.data.map(m => m.id)).not.toContain(msgAllStaffId);

      // OFFICE risolve msgTeacher1ToOfficeId
      const resolveRes = await request(app)
        .patch(`/api/board/${msgTeacher1ToOfficeId}/status`)
        .set('Authorization', `Bearer ${officeToken}`)
        .send({ workflow_status: 'RISOLTO' });
      expect(resolveRes.status).toBe(200);
      expect(resolveRes.body.data.workflow_status).toBe('RISOLTO');
      expect(resolveRes.body.data.resolved_by).toBe('00000000-0000-0000-0000-000000000010');
      expect(resolveRes.body.data.resolved_at).toBeTruthy();

      const summaryAfter = await request(app)
        .get('/api/board/unread-summary')
        .set('Authorization', `Bearer ${teacher1Token}`);
      expect(summaryAfter.status).toBe(200);
      expect(summaryAfter.body.data.unread_count).toBe(2);
      expect(summaryAfter.body.data.to_handle_count).toBe(1);
    });
  });
});
