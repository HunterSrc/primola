const fs = require('fs');
const path = require('path');
const studentRepository = require('../repositories/studentRepository');
const auditRepository = require('../repositories/auditRepository');
const { sendSuccess, sendError } = require('../utils/responseFormat');
const { isValidTutor } = require('../utils/tutorValidation');
const { getConsentsDir, verifyPdfMagicBytes } = require('../middlewares/uploadConsent');

exports.getAllStudents = async (req, res, next) => {
  try {
    const students = await studentRepository.getStudentsWithTutors();
    return sendSuccess(res, 200, students);
  } catch (error) {
    next(error);
  }
};

const validateWeeklyMeals = (student) => {
  if (student.pasti_settimanali === undefined) return null;
  const days = Array.isArray(student.giorni_abbonamento) ? student.giorni_abbonamento : [];
  const meals = student.pasti_settimanali;
  if (!Number.isInteger(meals) || meals < 0 || meals > days.length) {
    return `Il campo 'pasti_settimanali' deve essere un numero intero compreso tra 0 e ${days.length} (numero di giorni di abbonamento).`;
  }
  return null;
};

const cleanupUploadedFile = (file) => {
  if (file && file.path) {
    try {
      if (fs.existsSync(file.path)) {
        fs.unlinkSync(file.path);
      }
    } catch (_) {
      // ignore cleanup error
    }
  }
};

const safeRemoveConsentFile = (storedPath) => {
  if (!storedPath) return;
  try {
    const consentsDir = path.resolve(getConsentsDir());
    const resolved = path.resolve(consentsDir, path.basename(storedPath));
    if (resolved.startsWith(consentsDir + path.sep) && fs.existsSync(resolved)) {
      fs.unlinkSync(resolved);
    }
  } catch (_) {
    // ignore cleanup error
  }
};

exports.createStudent = async (req, res, next) => {
  const { student, tutors } = req.body;

  if (!student || !student.first_name || !student.last_name) {
    return sendError(res, 400, "I campi 'first_name' e 'last_name' dello studente sono obbligatori.");
  }

  if (!Array.isArray(tutors) || tutors.length === 0 || !tutors.every(isValidTutor)) {
    return sendError(res, 400, 'È obbligatorio inserire almeno un tutore valido (nome, cognome e telefono con almeno 6 cifre).');
  }

  const mealsError = validateWeeklyMeals(student);
  if (mealsError) {
    return sendError(res, 400, mealsError);
  }

  try {
    const result = await studentRepository.createStudentWithTutors(student, tutors);
    await auditRepository.logAction({
      req,
      entityType: 'STUDENT',
      entityId: result.student_id || result.id,
      action: 'CREATE',
      summary: `Creato studente ${student.first_name} ${student.last_name}`
    });
    return sendSuccess(res, 201, result);
  } catch (error) {
    next(error);
  }
};

exports.getStudentById = async (req, res, next) => {
  const { id } = req.params;
  try {
    const student = await studentRepository.getStudentById(id);
    if (!student) {
      return sendError(res, 404, 'Studente non trovato.');
    }
    return sendSuccess(res, 200, student);
  } catch (error) {
    next(error);
  }
};

exports.updateStudent = async (req, res, next) => {
  const { id } = req.params;
  const { student, tutors } = req.body;

  if (!student || !student.first_name || !student.last_name) {
    return sendError(res, 400, "I campi 'first_name' e 'last_name' dello studente sono obbligatori.");
  }

  if (tutors !== undefined && (!Array.isArray(tutors) || tutors.length === 0 || !tutors.every(isValidTutor))) {
    return sendError(res, 400, 'È obbligatorio inserire almeno un tutore valido (nome, cognome e telefono con almeno 6 cifre).');
  }

  const mealsError = validateWeeklyMeals(student);
  if (mealsError) {
    return sendError(res, 400, mealsError);
  }

  try {
    const result = await studentRepository.updateStudentWithTutors(id, student, tutors);
    if (!result) {
      return sendError(res, 404, 'Studente non trovato.');
    }
    await auditRepository.logAction({
      req,
      entityType: 'STUDENT',
      entityId: id,
      action: 'UPDATE',
      summary: `Aggiornato studente ${student.first_name} ${student.last_name}`
    });
    return sendSuccess(res, 200, result);
  } catch (error) {
    next(error);
  }
};

exports.getDelegates = async (req, res, next) => {
  try {
    const { id } = req.params;
    const exists = await studentRepository.studentExists(id);
    if (!exists) {
      return sendError(res, 404, 'Studente non trovato.');
    }
    const delegates = await studentRepository.getDelegatesByStudentId(id);
    return sendSuccess(res, 200, delegates);
  } catch (error) {
    next(error);
  }
};

exports.createDelegate = async (req, res, next) => {
  try {
    const { id } = req.params;
    const exists = await studentRepository.studentExists(id);
    if (!exists) {
      return sendError(res, 404, 'Studente non trovato.');
    }

    const body = req.body || {};
    const nome = body.nome !== undefined ? body.nome : body.first_name;
    const cognome = body.cognome !== undefined ? body.cognome : body.last_name;
    const docNum = body.documento_numero;

    if (!nome || !String(nome).trim() || !cognome || !String(cognome).trim() || !docNum || !String(docNum).trim()) {
      return sendError(res, 400, 'Nome, cognome e numero documento del delegato sono obbligatori.');
    }

    const created = await studentRepository.createDelegate(id, body);
    await auditRepository.logAction({
      req,
      entityType: 'DELEGATE',
      entityId: created.id,
      action: 'CREATE',
      summary: `Aggiunto delegato ${nome} ${cognome} per studente ${id}`,
      details: { student_id: id }
    });
    return sendSuccess(res, 201, created);
  } catch (error) {
    next(error);
  }
};

exports.updateDelegate = async (req, res, next) => {
  try {
    const { id, delegateId } = req.params;
    const body = req.body || {};

    const nomeVal = body.nome !== undefined ? body.nome : body.first_name;
    const cognomeVal = body.cognome !== undefined ? body.cognome : body.last_name;

    if (nomeVal !== undefined && !String(nomeVal).trim()) {
      return sendError(res, 400, 'Il nome del delegato non può essere vuoto.');
    }
    if (cognomeVal !== undefined && !String(cognomeVal).trim()) {
      return sendError(res, 400, 'Il cognome del delegato non può essere vuoto.');
    }
    if (body.documento_numero !== undefined && !String(body.documento_numero).trim()) {
      return sendError(res, 400, 'Il numero documento del delegato non può essere vuoto.');
    }

    const updated = await studentRepository.updateDelegate(id, delegateId, body);
    if (!updated) {
      return sendError(res, 404, 'Delegato non trovato.');
    }
    await auditRepository.logAction({
      req,
      entityType: 'DELEGATE',
      entityId: delegateId,
      action: 'UPDATE',
      summary: `Aggiornato delegato ${delegateId} per studente ${id}`,
      details: { student_id: id }
    });
    return sendSuccess(res, 200, updated);
  } catch (error) {
    next(error);
  }
};

exports.deleteDelegate = async (req, res, next) => {
  try {
    const { id, delegateId } = req.params;
    const deleted = await studentRepository.deleteDelegate(id, delegateId);
    if (!deleted) {
      return sendError(res, 404, 'Delegato non trovato.');
    }
    await auditRepository.logAction({
      req,
      entityType: 'DELEGATE',
      entityId: delegateId,
      action: 'DELETE',
      summary: `Eliminato delegato ${delegateId} per studente ${id}`,
      details: { student_id: id }
    });
    return sendSuccess(res, 200, { message: 'Delegato eliminato con successo.' });
  } catch (error) {
    next(error);
  }
};

exports.getConsents = async (req, res, next) => {
  try {
    const { id } = req.params;
    const exists = await studentRepository.studentExists(id);
    if (!exists) {
      return sendError(res, 404, 'Studente non trovato.');
    }
    const consents = await studentRepository.getConsentsByStudentId(id);
    return sendSuccess(res, 200, consents);
  } catch (error) {
    next(error);
  }
};

exports.upsertConsent = async (req, res, next) => {
  try {
    const { id } = req.params;
    const type = String(req.params.type || '').toUpperCase();

    if (!studentRepository.CONSENT_TYPES.includes(type)) {
      cleanupUploadedFile(req.file);
      return sendError(res, 400, `Tipo consenso non valido. Valori ammessi: ${studentRepository.CONSENT_TYPES.join(', ')}.`);
    }

    if (req.file) {
      try {
        verifyPdfMagicBytes(req.file.path);
      } catch (err) {
        return sendError(res, err.status || 400, err.message);
      }
    }

    const exists = await studentRepository.studentExists(id);
    if (!exists) {
      cleanupUploadedFile(req.file);
      return sendError(res, 404, 'Studente non trovato.');
    }

    const body = req.body || {};
    let isSigned;
    if (body.is_signed !== undefined) {
      isSigned = body.is_signed === true || body.is_signed === 'true';
    } else if (req.file) {
      isSigned = true;
    }

    const { consent, old_file_path } = await studentRepository.upsertConsent(id, type, {
      is_signed: isSigned,
      signed_date: body.signed_date !== undefined ? (body.signed_date || null) : undefined,
      file_path: req.file ? req.file.filename : undefined,
      file_original_name: req.file ? req.file.originalname : undefined,
      notes: body.notes
    });

    if (old_file_path) {
      safeRemoveConsentFile(old_file_path);
    }

    await auditRepository.logAction({
      req,
      entityType: 'CONSENT',
      entityId: consent.id,
      action: 'UPSERT',
      summary: `Aggiornato consenso ${type} per studente ${id}`,
      details: { student_id: id, consent_type: type, is_signed: consent.is_signed }
    });

    return sendSuccess(res, 200, consent);
  } catch (error) {
    cleanupUploadedFile(req.file);
    next(error);
  }
};

exports.downloadConsentFile = async (req, res, next) => {
  try {
    const { id } = req.params;
    const type = String(req.params.type || '').toUpperCase();

    if (!studentRepository.CONSENT_TYPES.includes(type)) {
      return sendError(res, 400, 'Tipo consenso non valido.');
    }

    const consent = await studentRepository.getConsentByStudentAndType(id, type);
    if (!consent || !consent.file_path) {
      return sendError(res, 404, 'File consenso non trovato.');
    }

    const consentsDir = path.resolve(getConsentsDir());
    const resolvedPath = path.resolve(consentsDir, path.basename(consent.file_path));

    if (!resolvedPath.startsWith(consentsDir + path.sep) || !fs.existsSync(resolvedPath)) {
      return sendError(res, 404, 'File consenso non trovato su disco.');
    }

    const safeName = String(consent.file_original_name || `${type}.pdf`).replace(/["\r\n]/g, '');
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${safeName}"`);
    return res.sendFile(resolvedPath);
  } catch (error) {
    next(error);
  }
};

exports.deleteConsentFile = async (req, res, next) => {
  try {
    const { id } = req.params;
    const type = String(req.params.type || '').toUpperCase();

    if (!studentRepository.CONSENT_TYPES.includes(type)) {
      return sendError(res, 400, 'Tipo consenso non valido.');
    }

    const result = await studentRepository.clearConsentFile(id, type);
    if (!result) {
      return sendError(res, 404, 'File consenso non trovato.');
    }

    safeRemoveConsentFile(result.old_file_path);
    await auditRepository.logAction({
      req,
      entityType: 'CONSENT',
      entityId: result.consent.id,
      action: 'DELETE_FILE',
      summary: `Rimosso file consenso ${type} per studente ${id}`,
      details: { student_id: id, consent_type: type }
    });
    return sendSuccess(res, 200, result.consent);
  } catch (error) {
    next(error);
  }
};
