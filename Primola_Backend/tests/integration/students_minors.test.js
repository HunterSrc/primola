const fs = require('fs');
const os = require('os');
const path = require('path');
const request = require('supertest');
const jwt = require('jsonwebtoken');

process.env.USE_MEMORY_DB = 'true';
const tmpUploadsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'primola-consents-test-'));
process.env.UPLOADS_DIR = tmpUploadsDir;

const db = require('../../src/config/database');
const app = require('../../src/app');

describe('Students Minors, Tutor Validation, ARCI 30/09, Delegates & Consent PDFs', () => {
  const secret = process.env.JWT_SECRET || 'primola_access_secret_fallback';

  const adminToken = jwt.sign(
    { id: '00000000-0000-0000-0000-000000000001', email: 'admin@primola.it', groups: ['ADMIN'] },
    secret
  );

  const officeToken = jwt.sign(
    { id: '00000000-0000-0000-0000-000000000010', email: 'office@primola.it', groups: ['OFFICE'] },
    secret
  );

  const teacherToken = jwt.sign(
    { id: '00000000-0000-0000-0000-000000000011', email: 'teacher@primola.it', groups: ['TEACHER'] },
    secret
  );

  let legacyStudentId;
  let validStudentId;
  let delegateId;

  beforeAll(async () => {
    process.env.USE_MEMORY_DB = 'true';
    await db.testConnection();
    await db.query('DELETE FROM student_consents');
    await db.query('DELETE FROM student_pickup_delegates');
    await db.query('DELETE FROM tutors');
    await db.query('DELETE FROM students');
    await db.query('DELETE FROM course_students');

    // Insert a legacy student with a placeholder tutor directly in DB
    const legacyStudentRes = await db.query(
      `INSERT INTO students (nome, cognome, data_nascita, scuola)
       VALUES ('Legacy', 'Bimbo', '2017-05-10', 'Elementare')
       RETURNING id`
    );
    legacyStudentId = legacyStudentRes.rows[0].id;

    await db.query(
      `INSERT INTO tutors (student_id, is_main_contact, nome, cognome, telefono, note)
       VALUES ($1, true, 'Nessun tutore', 'N/D', 'nn', 'Genitore')`,
      [legacyStudentId]
    );
  });

  afterAll(() => {
    fs.rmSync(tmpUploadsDir, { recursive: true, force: true });
  });

  describe('Tutor Validation on POST /api/students', () => {
    it('rejects missing tutors array with 400', async () => {
      const res = await request(app)
        .post('/api/students')
        .set('Authorization', `Bearer ${officeToken}`)
        .send({
          student: { first_name: 'Giulia', last_name: 'Neri' }
        });
      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
    });

    it('rejects placeholder tutor values (Nessun tutore, N/D, nn) with 400', async () => {
      const res = await request(app)
        .post('/api/students')
        .set('Authorization', `Bearer ${officeToken}`)
        .send({
          student: { first_name: 'Giulia', last_name: 'Neri' },
          tutors: [{ first_name: 'Nessun tutore', last_name: 'N/D', phone: 'nn' }]
        });
      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
    });

    it('rejects tutor with phone having fewer than 6 digits with 400', async () => {
      const res = await request(app)
        .post('/api/students')
        .set('Authorization', `Bearer ${officeToken}`)
        .send({
          student: { first_name: 'Giulia', last_name: 'Neri' },
          tutors: [{ first_name: 'Anna', last_name: 'Neri', phone: '12345' }]
        });
      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
    });

    it('creates student with valid tutor, emergency contact and ARCI 30/09 rule', async () => {
      const res = await request(app)
        .post('/api/students')
        .set('Authorization', `Bearer ${officeToken}`)
        .send({
          student: {
            first_name: 'Giulia',
            last_name: 'Neri',
            possiede_tessera: true,
            anno_tessera_arci: '2026/2027',
            data_scadenza_tessera: '2026-12-31',
            numero_tessera_arci: 'ARCI-001',
            indirizzo_residenza: 'Via Puccini, 26',
            luogo_residenza: 'Imola',
            emergency_contact_name: 'Nonna Rosa',
            emergency_contact_phone: '+39 333 9876543',
            emergency_contact_relation: 'Nonna'
          },
          tutors: [
            { first_name: 'Marco', last_name: 'Neri', phone: '+39 333 1234567', email: 'marco@example.com' }
          ]
        });
      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      validStudentId = res.body.data.student_id;

      const detailRes = await request(app)
        .get(`/api/students/${validStudentId}`)
        .set('Authorization', `Bearer ${officeToken}`);
      expect(detailRes.status).toBe(200);
      expect(detailRes.body.data.data_scadenza_tessera).toBe('2027-09-30');
      expect(detailRes.body.data.indirizzo_residenza).toBe('Via Puccini, 26');
      expect(detailRes.body.data.luogo_residenza).toBe('Imola');
      expect(detailRes.body.data.residenza).toBe('Via Puccini, 26, Imola');
      expect(detailRes.body.data.emergency_contact_name).toBe('Nonna Rosa');
      expect(detailRes.body.data.is_anagrafica_incompleta).toBe(false);
      expect(Array.isArray(detailRes.body.data.pickup_delegates)).toBe(true);
      expect(Array.isArray(detailRes.body.data.consents)).toBe(true);
    });
  });

  describe('Legacy student flag on GET /api/students', () => {
    it('flags legacy student with placeholder tutor as is_anagrafica_incompleta: true', async () => {
      const res = await request(app)
        .get('/api/students')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(res.status).toBe(200);
      const legacy = res.body.data.find((s) => s.student_id === legacyStudentId);
      const valid = res.body.data.find((s) => s.student_id === validStudentId);
      expect(legacy).toBeDefined();
      expect(legacy.is_anagrafica_incompleta).toBe(true);
      expect(valid).toBeDefined();
      expect(valid.is_anagrafica_incompleta).toBe(false);
      expect(valid.possiede_tessera).toBe(true);
      expect(valid.data_scadenza_tessera).toBe('2027-09-30');
      expect(typeof valid.delegates_count).toBe('number');
      expect(valid.consents_summary).toBeDefined();
    });
  });

  describe('Autonomous Pickup Delegates CRUD', () => {
    it('allows POST /api/students/:id/delegates even on legacy student with incomplete tutor', async () => {
      const res = await request(app)
        .post(`/api/students/${legacyStudentId}/delegates`)
        .set('Authorization', `Bearer ${officeToken}`)
        .send({
          nome: 'Zio',
          cognome: 'Paolo',
          relazione: 'Zio',
          telefono: '+39 340 1122334',
          documento_tipo: 'Carta Identità',
          documento_numero: 'CA12345BB'
        });
      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.documento_numero).toBe('CA12345BB');
      delegateId = res.body.data.id;
    });

    it('supports GET, PUT and DELETE on /api/students/:id/delegates', async () => {
      const listRes = await request(app)
        .get(`/api/students/${legacyStudentId}/delegates`)
        .set('Authorization', `Bearer ${officeToken}`);
      expect(listRes.status).toBe(200);
      expect(listRes.body.data.length).toBe(1);

      const putRes = await request(app)
        .put(`/api/students/${legacyStudentId}/delegates/${delegateId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ telefono: '+39 340 9998887' });
      expect(putRes.status).toBe(200);
      expect(putRes.body.data.telefono).toBe('+39 340 9998887');

      const delRes = await request(app)
        .delete(`/api/students/${legacyStudentId}/delegates/${delegateId}`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(delRes.status).toBe(200);
    });
  });

  describe('Consents & PDF Upload with Magic-Bytes Verification', () => {
    it('accepts valid %PDF-1.4 buffer, streams PDF to ADMIN/OFFICE, rejects TEACHER with 401/403', async () => {
      const validPdf = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n');
      const uploadRes = await request(app)
        .post(`/api/students/${validStudentId}/consents/PRIVACY`)
        .set('Authorization', `Bearer ${officeToken}`)
        .field('is_signed', 'true')
        .field('signed_date', '2026-10-05')
        .attach('file', validPdf, { filename: 'privacy.pdf', contentType: 'application/pdf' });

      expect(uploadRes.status).toBe(200);
      expect(uploadRes.body.success).toBe(true);
      expect(uploadRes.body.data.is_signed).toBe(true);
      expect(uploadRes.body.data.has_file).toBe(true);

      const fileRes = await request(app)
        .get(`/api/students/${validStudentId}/consents/PRIVACY/file`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(fileRes.status).toBe(200);
      expect(fileRes.headers['content-type']).toMatch(/application\/pdf/);

      const teacherRes = await request(app)
        .get(`/api/students/${validStudentId}/consents/PRIVACY/file`)
        .set('Authorization', `Bearer ${teacherToken}`);
      expect([401, 403]).toContain(teacherRes.status);
    });

    it('Review Focus #2: rejects fake.pdf (text content) with 400 and leaves no file on disk', async () => {
      const consentsDir = path.join(tmpUploadsDir, 'consents');
      const beforeFiles = fs.existsSync(consentsDir) ? fs.readdirSync(consentsDir) : [];

      const fakePdf = Buffer.from('This is plain text pretending to be a PDF');
      const res = await request(app)
        .post(`/api/students/${validStudentId}/consents/PHOTO_VIDEO`)
        .set('Authorization', `Bearer ${officeToken}`)
        .field('is_signed', 'true')
        .attach('file', fakePdf, { filename: 'fake.pdf', contentType: 'application/pdf' });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);

      const afterFiles = fs.existsSync(consentsDir) ? fs.readdirSync(consentsDir) : [];
      expect(afterFiles).toEqual(beforeFiles);
    });
  });

  describe('Course Students ARCI 30/09 Enforcement', () => {
    it('POST /api/course-students forces data_scadenza_tessera to YYYY-09-30 regardless of submitted date', async () => {
      const res = await request(app)
        .post('/api/course-students')
        .set('Authorization', `Bearer ${officeToken}`)
        .send({
          nome: 'Elena',
          cognome: 'Corsi',
          possiede_tessera: true,
          anno_tessera_arci: '2026/2027',
          data_scadenza_tessera: '2026-12-25'
        });

      expect(res.status).toBe(201);
      expect(res.body.data.data_scadenza_tessera).toBe('2027-09-30');
      expect(res.body.data.anno_tessera_arci).toBe('2026/2027');
    });
  });
});
