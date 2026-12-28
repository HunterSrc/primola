const db = require('../config/database');
const { resolveArciCard, computeCardStatus, formatDateStr } = require('../utils/arciCard');
const { isValidTutor } = require('../utils/tutorValidation');

const CONSENT_TYPES = ['PHOTO_VIDEO', 'EXITS_TRANSPORT', 'PRIVACY'];

const normalizeConsentRow = (type, row) => ({
  id: row ? row.id : null,
  consent_type: type,
  is_signed: row ? Boolean(row.is_signed) : false,
  signed_date: row && row.signed_date ? formatDateStr(row.signed_date) : null,
  has_file: Boolean(row && row.file_path),
  file_original_name: row ? row.file_original_name || null : null,
  notes: row ? row.notes || '' : '',
  updated_at: row ? row.updated_at || null : null
});

const buildConsentsList = (rows = []) => {
  const byType = new Map();
  for (const r of rows) {
    byType.set(r.consent_type, r);
  }
  return CONSENT_TYPES.map((type) => normalizeConsentRow(type, byType.get(type)));
};

const getStudentsWithTutors = async () => {
  try {
    const query = `
      SELECT * FROM (
        SELECT DISTINCT ON (s.id)
          s.id AS student_id,
          s.nome AS student_first_name,
          s.cognome AS student_last_name,
          s.scuola,
          s.classe,
          s.allergeni_note,
          s.vaccinazioni_note,
          s.data_nascita,
          s.luogo_nascita,
          s.residenza,
          s.indirizzo_residenza,
          s.luogo_residenza,
          s.possiede_tessera,
          s.numero_tessera_arci,
          s.anno_tessera_arci,
          s.data_scadenza_tessera,
          s.emergency_contact_name,
          s.emergency_contact_phone,
          s.emergency_contact_relation,
          s.giorni_abbonamento,
          s.pasti_settimanali,
          s.created_at,
          t.id AS tutor_id,
          t.nome AS tutor_first_name,
          t.cognome AS tutor_last_name,
          t.telefono AS tutor_phone,
          t.email AS tutor_email,
          t.note AS tutor_relationship,
          t.is_main_contact
        FROM students s
        LEFT JOIN tutors t ON s.id = t.student_id
        ORDER BY s.id, t.is_main_contact DESC NULLS LAST, t.created_at ASC
      ) sub
      ORDER BY student_last_name ASC, student_first_name ASC;
    `;
    const result = await db.query(query);
    const rows = result?.rows || [];

    const delegatesCountRes = await db.query(
      `SELECT student_id, COUNT(*)::int AS cnt FROM student_pickup_delegates GROUP BY student_id;`
    );
    const consentsRes = await db.query(
      `SELECT student_id, consent_type, is_signed FROM student_consents;`
    );

    const delegatesMap = new Map();
    for (const r of (delegatesCountRes?.rows || [])) {
      delegatesMap.set(r.student_id, parseInt(r.cnt, 10) || 0);
    }

    const consentsMap = new Map();
    for (const r of (consentsRes?.rows || [])) {
      if (!consentsMap.has(r.student_id)) {
        consentsMap.set(r.student_id, {
          PHOTO_VIDEO: false,
          EXITS_TRANSPORT: false,
          PRIVACY: false
        });
      }
      if (r.consent_type in consentsMap.get(r.student_id)) {
        consentsMap.get(r.student_id)[r.consent_type] = Boolean(r.is_signed);
      }
    }

    return rows.map((row) => {
      const possiede_tessera = Boolean(row.possiede_tessera);
      const data_scadenza_tessera = formatDateStr(row.data_scadenza_tessera) || null;
      const { card_status, days_to_expiry } = computeCardStatus(possiede_tessera, data_scadenza_tessera);
      const hasValidTutor = Boolean(
        row.tutor_id &&
          isValidTutor({
            first_name: row.tutor_first_name,
            last_name: row.tutor_last_name,
            phone: row.tutor_phone
          })
      );

      return {
        ...row,
        possiede_tessera,
        data_scadenza_tessera,
        card_status,
        days_to_expiry,
        is_anagrafica_incompleta: !hasValidTutor,
        delegates_count: delegatesMap.get(row.student_id) || 0,
        consents_summary: consentsMap.get(row.student_id) || {
          PHOTO_VIDEO: false,
          EXITS_TRANSPORT: false,
          PRIVACY: false
        }
      };
    });
  } catch (error) {
    console.error('❌ Errore fetch studenti:', error.message);
    throw error;
  }
};

const createStudentWithTutors = async (studentData, tutorsList) => {
  const client = await db.getPool().connect();

  try {
    await client.query('BEGIN');

    const arci = resolveArciCard({
      possiede_tessera: studentData.possiede_tessera,
      anno_tessera_arci: studentData.anno_tessera_arci
    });

    const resolvedResidence =
      (studentData.residenza && String(studentData.residenza).trim()) ||
      [studentData.indirizzo_residenza, studentData.luogo_residenza]
        .map((v) => (v ? String(v).trim() : ''))
        .filter(Boolean)
        .join(', ') ||
      'N/D';

    const insertStudentQuery = `
      INSERT INTO students (
        nome, cognome, data_nascita, luogo_nascita, residenza,
        indirizzo_residenza, luogo_residenza, scuola,
        giorni_abbonamento, pasti_settimanali, classe, allergeni_note, vaccinazioni_note,
        possiede_tessera, numero_tessera_arci, anno_tessera_arci, data_scadenza_tessera,
        emergency_contact_name, emergency_contact_phone, emergency_contact_relation
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20)
      RETURNING id;
    `;
    const studentRes = await client.query(insertStudentQuery, [
      studentData.first_name,
      studentData.last_name,
      studentData.data_nascita || '2000-01-01',
      studentData.luogo_nascita || 'N/D',
      resolvedResidence,
      studentData.indirizzo_residenza ? String(studentData.indirizzo_residenza).trim() : '',
      studentData.luogo_residenza ? String(studentData.luogo_residenza).trim() : '',
      studentData.scuola || 'N/D',
      studentData.giorni_abbonamento || [],
      studentData.pasti_settimanali ?? 0,
      studentData.classe ?? studentData.class_section ?? '',
      studentData.allergeni_note ?? studentData.allergies_notes ?? '',
      studentData.vaccinazioni_note ?? studentData.vaccinations_notes ?? '',
      arci.possiede_tessera,
      arci.possiede_tessera ? (studentData.numero_tessera_arci || '') : '',
      arci.anno_tessera_arci,
      arci.data_scadenza_tessera,
      studentData.emergency_contact_name || '',
      studentData.emergency_contact_phone || '',
      studentData.emergency_contact_relation || ''
    ]);
    const studentId = studentRes.rows[0].id;

    const insertedTutors = [];

    if (tutorsList && tutorsList.length > 0) {
      for (const [index, tutorData] of tutorsList.entries()) {
        const isMainContact = tutorData.is_main_contact !== undefined ? !!tutorData.is_main_contact : (index === 0);
        const insertTutorQuery = `
          INSERT INTO tutors (student_id, is_main_contact, nome, cognome, telefono, email, residenza, note)
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
          RETURNING id;
        `;
        const tutorRes = await client.query(insertTutorQuery, [
          studentId,
          isMainContact,
          tutorData.first_name,
          tutorData.last_name,
          tutorData.phone || '',
          tutorData.email || '',
          tutorData.residenza || 'N/D',
          tutorData.relationship || tutorData.note || 'Genitore'
        ]);
        insertedTutors.push({ ...tutorData, id: tutorRes.rows[0].id });
      }
    }

    await client.query('COMMIT');

    return {
      student_id: studentId,
      tutors: insertedTutors
    };
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('❌ Errore transazione studente:', error.message);
    throw error;
  } finally {
    client.release();
  }
};

const getStudentById = async (studentId) => {
  try {
    const studentQuery = `
      SELECT 
        id,
        nome,
        cognome,
        data_nascita,
        luogo_nascita,
        residenza,
        indirizzo_residenza,
        luogo_residenza,
        scuola,
        classe,
        allergeni_note,
        vaccinazioni_note,
        possiede_tessera,
        numero_tessera_arci,
        anno_tessera_arci,
        data_scadenza_tessera,
        emergency_contact_name,
        emergency_contact_phone,
        emergency_contact_relation,
        giorni_abbonamento,
        giorni_mensa,
        pasti_settimanali,
        created_at,
        updated_at
      FROM students
      WHERE id = $1;
    `;
    const studentRes = await db.query(studentQuery, [studentId]);
    if (studentRes.rows.length === 0) {
      return null;
    }

    const tutorsQuery = `
      SELECT 
        id,
        student_id,
        is_main_contact,
        nome,
        cognome,
        telefono,
        email,
        residenza,
        note,
        CASE WHEN note IS NULL OR note = '' THEN 'Genitore' ELSE note END AS relationship
      FROM tutors
      WHERE student_id = $1
      ORDER BY is_main_contact DESC, created_at ASC;
    `;
    const tutorsRes = await db.query(tutorsQuery, [studentId]);

    const delegatesRes = await db.query(
      `SELECT id, student_id, nome, cognome, relazione, telefono, documento_tipo, documento_numero, note, created_at, updated_at
       FROM student_pickup_delegates
       WHERE student_id = $1
       ORDER BY created_at ASC;`,
      [studentId]
    );

    const consentsRes = await db.query(
      `SELECT id, student_id, consent_type, is_signed, signed_date, file_path, file_original_name, notes, updated_at
       FROM student_consents
       WHERE student_id = $1;`,
      [studentId]
    );

    const student = studentRes.rows[0];
    const tutors = tutorsRes?.rows || [];
    const possiede_tessera = Boolean(student.possiede_tessera);
    const data_scadenza_tessera = formatDateStr(student.data_scadenza_tessera) || null;
    const { card_status, days_to_expiry } = computeCardStatus(possiede_tessera, data_scadenza_tessera);

    student.possiede_tessera = possiede_tessera;
    student.data_scadenza_tessera = data_scadenza_tessera;
    student.card_status = card_status;
    student.days_to_expiry = days_to_expiry;
    student.tutors = tutors;
    student.pickup_delegates = delegatesRes?.rows || [];
    student.consents = buildConsentsList(consentsRes?.rows || []);
    student.is_anagrafica_incompleta = tutors.length === 0 || !tutors.some(isValidTutor);

    return student;
  } catch (error) {
    console.error('❌ Errore getStudentById:', error.message);
    throw error;
  }
};

const updateStudentWithTutors = async (studentId, studentData, tutorsList) => {
  const client = await db.getPool().connect();

  try {
    await client.query('BEGIN');

    let arciUpdate = {
      possiede_tessera: null,
      numero_tessera_arci: studentData.numero_tessera_arci ?? null,
      anno_tessera_arci: null,
      data_scadenza_tessera: null,
      updateExpiry: false
    };

    if (studentData.possiede_tessera !== undefined || studentData.anno_tessera_arci !== undefined) {
      const resolved = resolveArciCard({
        possiede_tessera: studentData.possiede_tessera !== undefined ? studentData.possiede_tessera : true,
        anno_tessera_arci: studentData.anno_tessera_arci
      });
      arciUpdate = {
        possiede_tessera: studentData.possiede_tessera !== undefined ? resolved.possiede_tessera : null,
        numero_tessera_arci: resolved.possiede_tessera
          ? (studentData.numero_tessera_arci ?? null)
          : '',
        anno_tessera_arci: resolved.anno_tessera_arci,
        data_scadenza_tessera: resolved.data_scadenza_tessera,
        updateExpiry: true
      };
    }

    const hasAddressInput =
      studentData.indirizzo_residenza !== undefined || studentData.luogo_residenza !== undefined;
    const computedResidence = hasAddressInput
      ? ([studentData.indirizzo_residenza, studentData.luogo_residenza]
          .map((v) => (v ? String(v).trim() : ''))
          .filter(Boolean)
          .join(', ') || null)
      : null;
    const resolvedResidence =
      (studentData.residenza && String(studentData.residenza).trim() && studentData.residenza !== 'N/D'
        ? String(studentData.residenza).trim()
        : null) ??
      computedResidence ??
      (studentData.residenza ?? null);

    const updateStudentQuery = `
      UPDATE students 
      SET 
        nome = COALESCE($1, nome),
        cognome = COALESCE($2, cognome),
        data_nascita = COALESCE($3, data_nascita),
        luogo_nascita = COALESCE($4, luogo_nascita),
        residenza = COALESCE($5, residenza),
        scuola = COALESCE($6, scuola),
        giorni_abbonamento = $7,
        pasti_settimanali = COALESCE($8, pasti_settimanali),
        classe = COALESCE($9, classe),
        allergeni_note = COALESCE($10, allergeni_note),
        vaccinazioni_note = COALESCE($11, vaccinazioni_note),
        possiede_tessera = COALESCE($12, possiede_tessera),
        numero_tessera_arci = COALESCE($13, numero_tessera_arci),
        anno_tessera_arci = CASE WHEN $14 THEN $15 ELSE anno_tessera_arci END,
        data_scadenza_tessera = CASE WHEN $14 THEN $16::date ELSE data_scadenza_tessera END,
        emergency_contact_name = COALESCE($17, emergency_contact_name),
        emergency_contact_phone = COALESCE($18, emergency_contact_phone),
        emergency_contact_relation = COALESCE($19, emergency_contact_relation),
        indirizzo_residenza = COALESCE($20, indirizzo_residenza),
        luogo_residenza = COALESCE($21, luogo_residenza),
        updated_at = NOW()
      WHERE id = $22
      RETURNING *;
    `;
    const studentRes = await client.query(updateStudentQuery, [
      studentData.first_name,
      studentData.last_name,
      studentData.data_nascita,
      studentData.luogo_nascita,
      resolvedResidence,
      studentData.scuola,
      studentData.giorni_abbonamento || [],
      studentData.pasti_settimanali ?? 0,
      studentData.classe ?? studentData.class_section,
      studentData.allergeni_note ?? studentData.allergies_notes,
      studentData.vaccinazioni_note ?? studentData.vaccinations_notes,
      arciUpdate.possiede_tessera,
      arciUpdate.numero_tessera_arci,
      arciUpdate.updateExpiry,
      arciUpdate.anno_tessera_arci,
      arciUpdate.data_scadenza_tessera,
      studentData.emergency_contact_name ?? null,
      studentData.emergency_contact_phone ?? null,
      studentData.emergency_contact_relation ?? null,
      studentData.indirizzo_residenza !== undefined
        ? String(studentData.indirizzo_residenza || '').trim()
        : null,
      studentData.luogo_residenza !== undefined
        ? String(studentData.luogo_residenza || '').trim()
        : null,
      studentId
    ]);

    if (studentRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return null;
    }

    let updatedTutors = [];
    if (tutorsList && Array.isArray(tutorsList)) {
      await client.query('DELETE FROM tutors WHERE student_id = $1;', [studentId]);
      for (const [index, tutorData] of tutorsList.entries()) {
        const isMainContact = tutorData.is_main_contact !== undefined ? !!tutorData.is_main_contact : (index === 0);
        const insertTutorQuery = `
          INSERT INTO tutors (student_id, is_main_contact, nome, cognome, telefono, email, residenza, note)
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
          RETURNING id;
        `;
        const tutorRes = await client.query(insertTutorQuery, [
          studentId,
          isMainContact,
          tutorData.first_name,
          tutorData.last_name,
          tutorData.phone || '',
          tutorData.email || '',
          tutorData.residenza || 'N/D',
          tutorData.relationship || tutorData.note || 'Genitore'
        ]);
        updatedTutors.push({ ...tutorData, id: tutorRes.rows[0].id });
      }
    }

    await client.query('COMMIT');
    return {
      student: studentRes.rows[0],
      tutors: updatedTutors
    };
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('❌ Errore transazione update studente:', error.message);
    throw error;
  } finally {
    client.release();
  }
};

const studentExists = async (studentId) => {
  const res = await db.query('SELECT id FROM students WHERE id = $1;', [studentId]);
  return res.rows.length > 0;
};

const getDelegatesByStudentId = async (studentId) => {
  const res = await db.query(
    `SELECT id, student_id, nome, cognome, relazione, telefono, documento_tipo, documento_numero, note, created_at, updated_at
     FROM student_pickup_delegates
     WHERE student_id = $1
     ORDER BY created_at ASC;`,
    [studentId]
  );
  return res.rows;
};

const createDelegate = async (studentId, data) => {
  const res = await db.query(
    `INSERT INTO student_pickup_delegates (student_id, nome, cognome, relazione, telefono, documento_tipo, documento_numero, note)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     RETURNING id, student_id, nome, cognome, relazione, telefono, documento_tipo, documento_numero, note, created_at, updated_at;`,
    [
      studentId,
      String(data.nome || data.first_name).trim(),
      String(data.cognome || data.last_name).trim(),
      String(data.relazione || data.relationship || '').trim(),
      String(data.telefono || data.phone || '').trim(),
      String(data.documento_tipo || '').trim(),
      String(data.documento_numero).trim(),
      String(data.note || '').trim()
    ]
  );
  return res.rows[0];
};

const updateDelegate = async (studentId, delegateId, data) => {
  const updates = [];
  const params = [];
  let idx = 1;

  const nomeVal = data.nome !== undefined ? data.nome : data.first_name;
  const cognomeVal = data.cognome !== undefined ? data.cognome : data.last_name;
  const relazioneVal = data.relazione !== undefined ? data.relazione : data.relationship;
  const telefonoVal = data.telefono !== undefined ? data.telefono : data.phone;

  if (nomeVal !== undefined) {
    updates.push(`nome = $${idx++}`);
    params.push(String(nomeVal).trim());
  }
  if (cognomeVal !== undefined) {
    updates.push(`cognome = $${idx++}`);
    params.push(String(cognomeVal).trim());
  }
  if (relazioneVal !== undefined) {
    updates.push(`relazione = $${idx++}`);
    params.push(String(relazioneVal).trim());
  }
  if (telefonoVal !== undefined) {
    updates.push(`telefono = $${idx++}`);
    params.push(String(telefonoVal).trim());
  }
  if (data.documento_tipo !== undefined) {
    updates.push(`documento_tipo = $${idx++}`);
    params.push(String(data.documento_tipo).trim());
  }
  if (data.documento_numero !== undefined) {
    updates.push(`documento_numero = $${idx++}`);
    params.push(String(data.documento_numero).trim());
  }
  if (data.note !== undefined) {
    updates.push(`note = $${idx++}`);
    params.push(String(data.note).trim());
  }

  if (updates.length === 0) {
    const existing = await db.query(
      `SELECT id, student_id, nome, cognome, relazione, telefono, documento_tipo, documento_numero, note, created_at, updated_at
       FROM student_pickup_delegates WHERE id = $1 AND student_id = $2;`,
      [delegateId, studentId]
    );
    return existing.rows[0] || null;
  }

  params.push(delegateId, studentId);
  const res = await db.query(
    `UPDATE student_pickup_delegates
     SET ${updates.join(', ')}, updated_at = NOW()
     WHERE id = $${idx++} AND student_id = $${idx}
     RETURNING id, student_id, nome, cognome, relazione, telefono, documento_tipo, documento_numero, note, created_at, updated_at;`,
    params
  );
  return res.rows[0] || null;
};

const deleteDelegate = async (studentId, delegateId) => {
  const res = await db.query(
    `DELETE FROM student_pickup_delegates WHERE id = $1 AND student_id = $2 RETURNING id;`,
    [delegateId, studentId]
  );
  return res.rowCount > 0;
};

const getConsentsByStudentId = async (studentId) => {
  const res = await db.query(
    `SELECT id, student_id, consent_type, is_signed, signed_date, file_path, file_original_name, notes, updated_at
     FROM student_consents
     WHERE student_id = $1;`,
    [studentId]
  );
  return buildConsentsList(res.rows);
};

const getConsentByStudentAndType = async (studentId, consentType) => {
  const res = await db.query(
    `SELECT id, student_id, consent_type, is_signed, signed_date, file_path, file_original_name, notes, updated_at
     FROM student_consents
     WHERE student_id = $1 AND consent_type = $2;`,
    [studentId, consentType]
  );
  return res.rows[0] || null;
};

const upsertConsent = async (studentId, consentType, data) => {
  const client = await db.getPool().connect();
  try {
    await client.query('BEGIN');

    const existingRes = await client.query(
      `SELECT id, is_signed, signed_date, file_path, file_original_name, notes
       FROM student_consents
       WHERE student_id = $1 AND consent_type = $2;`,
      [studentId, consentType]
    );
    const existing = existingRes.rows[0] || null;
    const oldFilePath = existing && data.file_path ? existing.file_path : null;

    let savedRow;
    if (existing) {
      const nextIsSigned = data.is_signed !== undefined ? Boolean(data.is_signed) : existing.is_signed;
      const nextSignedDate = data.signed_date !== undefined ? data.signed_date : existing.signed_date;
      const nextFilePath = data.file_path !== undefined ? data.file_path : existing.file_path;
      const nextFileOrig = data.file_original_name !== undefined ? data.file_original_name : existing.file_original_name;
      const nextNotes = data.notes !== undefined ? data.notes : existing.notes;

      const updateRes = await client.query(
        `UPDATE student_consents
         SET is_signed = $1,
             signed_date = $2,
             file_path = $3,
             file_original_name = $4,
             notes = $5,
             updated_at = NOW()
         WHERE id = $6
         RETURNING id, student_id, consent_type, is_signed, signed_date, file_path, file_original_name, notes, updated_at;`,
        [nextIsSigned, nextSignedDate || null, nextFilePath || null, nextFileOrig || null, nextNotes || '', existing.id]
      );
      savedRow = updateRes.rows[0];
    } else {
      const insertRes = await client.query(
        `INSERT INTO student_consents (student_id, consent_type, is_signed, signed_date, file_path, file_original_name, notes)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING id, student_id, consent_type, is_signed, signed_date, file_path, file_original_name, notes, updated_at;`,
        [
          studentId,
          consentType,
          Boolean(data.is_signed),
          data.signed_date || null,
          data.file_path || null,
          data.file_original_name || null,
          data.notes || ''
        ]
      );
      savedRow = insertRes.rows[0];
    }

    await client.query('COMMIT');
    return {
      consent: normalizeConsentRow(consentType, savedRow),
      old_file_path: oldFilePath
    };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
};

const clearConsentFile = async (studentId, consentType) => {
  const existing = await getConsentByStudentAndType(studentId, consentType);
  if (!existing || !existing.file_path) {
    return null;
  }
  const oldFilePath = existing.file_path;
  const res = await db.query(
    `UPDATE student_consents
     SET file_path = NULL, file_original_name = NULL, updated_at = NOW()
     WHERE id = $1
     RETURNING id, student_id, consent_type, is_signed, signed_date, file_path, file_original_name, notes, updated_at;`,
    [existing.id]
  );
  return {
    consent: normalizeConsentRow(consentType, res.rows[0]),
    old_file_path: oldFilePath
  };
};

module.exports = {
  CONSENT_TYPES,
  getStudentsWithTutors,
  createStudentWithTutors,
  getStudentById,
  updateStudentWithTutors,
  studentExists,
  getDelegatesByStudentId,
  createDelegate,
  updateDelegate,
  deleteDelegate,
  getConsentsByStudentId,
  getConsentByStudentAndType,
  upsertConsent,
  clearConsentFile
};
