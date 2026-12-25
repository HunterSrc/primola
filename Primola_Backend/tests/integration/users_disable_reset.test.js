const request = require('supertest');
process.env.USE_MEMORY_DB = 'true';
const db = require('../../src/config/database');
const app = require('../../src/app');

describe('User Soft-Disable & Password Reset Integration Tests', () => {
  let adminToken;
  let officeToken;
  const adminId = '00000000-0000-0000-0000-000000000001';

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
  });

  describe('Soft-Disable & Active Admin Protection', () => {
    let secondAdminId;
    let tempTeacherId;
    let tempTeacherToken;
    let tempTeacherRefresh;
    const tempEmail = `softdisable.${Date.now()}@primola.it`;
    const secondAdminEmail = `admin2.${Date.now()}@primola.it`;

    it('impedisce di disabilitare se stesso o l\'ultimo ADMIN attivo', async () => {
      const selfRes = await request(app)
        .delete(`/api/users/${adminId}`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(selfRes.status).toBe(400);

      // Crea un secondo admin e verifica che sia possibile disabilitarlo, ma non l'ultimo
      const createAdmin2 = await request(app)
        .post('/api/users')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          email: secondAdminEmail,
          password: 'Password123!',
          first_name: 'Secondo',
          last_name: 'Admin',
          groups: ['ADMIN']
        });
      expect(createAdmin2.status).toBe(201);
      secondAdminId = createAdmin2.body.data.id;

      // Disabilita il secondo admin -> ok perché resta admin@primola.it
      const disableAdmin2 = await request(app)
        .delete(`/api/users/${secondAdminId}`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(disableAdmin2.status).toBe(200);
      expect(disableAdmin2.body.data.user.status).toBe('DISABLED');
    });

    it('DELETE /api/users/:id imposta DISABLED e blocca login, refresh e token esistenti con 403', async () => {
      const createRes = await request(app)
        .post('/api/users')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          email: tempEmail,
          password: 'Password123!',
          first_name: 'Mario',
          last_name: 'Disabilitato',
          groups: ['TEACHER']
        });
      expect(createRes.status).toBe(201);
      tempTeacherId = createRes.body.data.id;

      const loginRes = await request(app)
        .post('/api/auth/login')
        .send({ email: tempEmail, password: 'Password123!' });
      expect(loginRes.status).toBe(200);
      tempTeacherToken = loginRes.body.data.accessToken;
      tempTeacherRefresh = loginRes.body.data.refreshToken;

      // Verifica che il token funzioni prima del disable
      const meBefore = await request(app)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${tempTeacherToken}`);
      expect(meBefore.status).toBe(200);

      // Soft-disable
      const delRes = await request(app)
        .delete(`/api/users/${tempTeacherId}`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(delRes.status).toBe(200);
      expect(delRes.body.data.user.status).toBe('DISABLED');

      // Token già emesso bloccato da verifyToken (403)
      const meAfter = await request(app)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${tempTeacherToken}`);
      expect(meAfter.status).toBe(403);

      // Nuovo login bloccato (403)
      const loginAfter = await request(app)
        .post('/api/auth/login')
        .send({ email: tempEmail, password: 'Password123!' });
      expect(loginAfter.status).toBe(403);

      // Refresh bloccato (403)
      const refreshAfter = await request(app)
        .post('/api/auth/refresh')
        .send({ refreshToken: tempTeacherRefresh });
      expect(refreshAfter.status).toBe(403);

      // Riabilitazione via PATCH /api/users/:id/status -> APPROVED
      const reenableRes = await request(app)
        .patch(`/api/users/${tempTeacherId}/status`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ status: 'APPROVED' });
      expect(reenableRes.status).toBe(200);
      expect(reenableRes.body.data.status).toBe('APPROVED');

      const loginReenabled = await request(app)
        .post('/api/auth/login')
        .send({ email: tempEmail, password: 'Password123!' });
      expect(loginReenabled.status).toBe(200);
    });
  });

  describe('Forgot Password, Admin Reset Password & Change Password', () => {
    let userId;
    const resetEmail = `reset.flow.${Date.now()}@primola.it`;
    const initialPassword = 'InitialPassword123!';
    const tempPassword = 'TempResetPassword1!';
    const finalPassword = 'FinalNewPassword99!';

    beforeAll(async () => {
      const createRes = await request(app)
        .post('/api/users')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          email: resetEmail,
          password: initialPassword,
          first_name: 'Elena',
          last_name: 'Reset',
          groups: ['TEACHER']
        });
      userId = createRes.body.data.id;
    });

    it('POST /api/auth/forgot-password ritorna sempre 200 e per utente esistente imposta flag + audit + bacheca OFFICE_ONLY', async () => {
      const unknownRes = await request(app)
        .post('/api/auth/forgot-password')
        .send({ email: 'inesistente.nessuno@primola.it' });
      expect(unknownRes.status).toBe(200);
      expect(unknownRes.body.success).toBe(true);

      const knownRes = await request(app)
        .post('/api/auth/forgot-password')
        .send({ email: resetEmail });
      expect(knownRes.status).toBe(200);
      expect(knownRes.body.success).toBe(true);

      const userDetail = await request(app)
        .get(`/api/users/${userId}`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(userDetail.status).toBe(200);
      expect(userDetail.body.data.password_reset_requested_at).toBeTruthy();

      const boardRes = await request(app)
        .get('/api/board?status=DA_GESTIRE')
        .set('Authorization', `Bearer ${officeToken}`);
      expect(boardRes.status).toBe(200);
      expect(boardRes.body.data.some(m => m.target_scope === 'OFFICE_ONLY' && m.body.includes(resetEmail))).toBe(true);
    });

    it('POST /api/users/:id/reset-password è riservato ad ADMIN e imposta password temporanea + must_change_password', async () => {
      const officeAttempt = await request(app)
        .post(`/api/users/${userId}/reset-password`)
        .set('Authorization', `Bearer ${officeToken}`)
        .send({ temporary_password: tempPassword });
      expect(officeAttempt.status).toBe(403);

      const adminReset = await request(app)
        .post(`/api/users/${userId}/reset-password`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ temporary_password: tempPassword });
      expect(adminReset.status).toBe(200);
      expect(adminReset.body.data.temporary_password).toBe(tempPassword);
      expect(adminReset.body.data.user.must_change_password).toBe(true);
      expect(adminReset.body.data.user.password_reset_requested_at).toBeNull();
    });

    it('POST /api/auth/change-password permette cambio senza current_password se must_change_password=true, poi la richiede', async () => {
      const tempLogin = await request(app)
        .post('/api/auth/login')
        .send({ email: resetEmail, password: tempPassword });
      expect(tempLogin.status).toBe(200);
      expect(tempLogin.body.data.user.must_change_password).toBe(true);
      const token = tempLogin.body.data.accessToken;

      // Cambio password forzato senza current_password
      const forcedChange = await request(app)
        .post('/api/auth/change-password')
        .set('Authorization', `Bearer ${token}`)
        .send({ new_password: finalPassword });
      expect(forcedChange.status).toBe(200);

      const meAfter = await request(app)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${token}`);
      expect(meAfter.status).toBe(200);
      expect(meAfter.body.data.must_change_password).toBe(false);

      // Ora must_change_password è false -> richiede current_password valida
      const wrongCurrent = await request(app)
        .post('/api/auth/change-password')
        .set('Authorization', `Bearer ${token}`)
        .send({ current_password: 'WrongPassword!', new_password: 'AnotherPassword1!' });
      expect(wrongCurrent.status).toBe(401);

      const validChange = await request(app)
        .post('/api/auth/change-password')
        .set('Authorization', `Bearer ${token}`)
        .send({ current_password: finalPassword, new_password: 'AnotherPassword1!' });
      expect(validChange.status).toBe(200);

      const finalLogin = await request(app)
        .post('/api/auth/login')
        .send({ email: resetEmail, password: 'AnotherPassword1!' });
      expect(finalLogin.status).toBe(200);
      expect(finalLogin.body.data.user.must_change_password).toBe(false);
    });
  });
});
