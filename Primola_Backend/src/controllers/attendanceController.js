const attendanceRepository = require('../repositories/attendanceRepository');
const auditRepository = require('../repositories/auditRepository');
const { sendSuccess, sendError } = require('../utils/responseFormat');
const { getUserGroups } = require('../middlewares/authMiddleware');

const VALID_STATUSES = new Set(['PLANNED', 'PRESENT', 'ABSENT']);

const isTeacherOnlyUser = (user) => {
  const userGroups = getUserGroups(user);
  return userGroups.length > 0 && !userGroups.includes('ADMIN') && !userGroups.includes('OFFICE') && userGroups.includes('TEACHER');
};

const stripEuroFields = (record) => {
  const copy = { ...record };
  delete copy.amount_paid;
  delete copy.price;
  delete copy.extra_days_total;
  delete copy.meals_total;
  delete copy.total_due;
  if (copy.package_alert_state === 'NO_PACKAGE') {
    copy.package_alert_state = 'OK';
  }
  return copy;
};

exports.getExpected = async (req, res, next) => {
  const { date } = req.query;

  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return sendError(res, 400, "Parametro 'date' mancante o formato non valido (richiesto YYYY-MM-DD).");
  }

  try {
    const isTeacherOnly = isTeacherOnlyUser(req.user);

    if (isTeacherOnly) {
      const hasShift = await attendanceRepository.hasTeacherShiftOnDate(req.user?.id, date);
      if (!hasShift) {
        return sendSuccess(res, 200, { has_shift: false, records: [] });
      }
      const expectedStudents = await attendanceRepository.getExpectedStudents(date);
      const teacherRecords = expectedStudents.map(stripEuroFields);
      return sendSuccess(res, 200, { has_shift: true, records: teacherRecords });
    }

    const expectedStudents = await attendanceRepository.getExpectedStudents(date);
    return sendSuccess(res, 200, { has_shift: true, records: expectedStudents });
  } catch (error) {
    next(error);
  }
};

exports.bulkUpsert = async (req, res, next) => {
  const attendances = req.body;

  if (!Array.isArray(attendances) || attendances.length === 0) {
    return sendError(res, 400, "Il body deve essere un array non vuoto di presenze.");
  }

  for (const item of attendances) {
    if (item.status !== undefined && !VALID_STATUSES.has(item.status)) {
      return sendError(res, 400, `Stato presenza non valido: '${item.status}'. Valori ammessi: PLANNED, PRESENT, ABSENT.`);
    }
  }

  try {
    const isTeacherOnly = isTeacherOnlyUser(req.user);

    let processedAttendances = attendances.map(item => {
      const status = VALID_STATUSES.has(item.status)
        ? item.status
        : (item.is_present ? 'PRESENT' : 'PLANNED');
      const isPresent = status === 'PRESENT';
      const canteenUsed = isPresent ? !!item.canteen_used : false;
      return {
        ...item,
        status,
        is_present: isPresent,
        canteen_used: canteenUsed
      };
    });

    // Se l'utente è solo TEACHER: richiede turno assegnato su tutte le date e può aggiornare solo studenti già registrati
    if (isTeacherOnly) {
      const dates = [...new Set(processedAttendances.map(a => a.date).filter(Boolean))];
      if (dates.length === 0) {
        return sendError(res, 403, 'Non hai un turno assegnato per questa data.');
      }

      for (const d of dates) {
        const hasShift = await attendanceRepository.hasTeacherShiftOnDate(req.user?.id, d);
        if (!hasShift) {
          return sendError(res, 403, 'Non hai un turno assegnato per questa data.');
        }
      }

      const existingMap = new Map();
      for (const d of dates) {
        const existingRecords = await attendanceRepository.getExpectedStudents(d);
        for (const rec of existingRecords) {
          existingMap.set(`${rec.student_id}_${d}`, rec);
        }
      }

      // Solo gli studenti già registrati dall'ufficio/admin possono essere aggiornati dal teacher (D6a: può aggiornare status e canteen_used)
      processedAttendances = processedAttendances.filter(item =>
        existingMap.has(`${item.student_id}_${item.date}`)
      );
    }

    const result = await attendanceRepository.bulkUpsertAttendances(processedAttendances);
    const dates = [...new Set(processedAttendances.map(a => a.date).filter(Boolean))];
    await auditRepository.logAction({
      req,
      entityType: 'ATTENDANCE',
      entityId: dates.length === 1 ? dates[0] : null,
      action: 'BULK_UPSERT',
      summary: `Salvate ${result.length} presenze (${dates.join(', ') || 'data N/D'})`,
      details: { count: result.length, dates }
    });

    return sendSuccess(res, 200, {
      message: `${result.length} presenze elaborate (inserite o aggiornate).`,
      records: result
    });
  } catch (error) {
    next(error);
  }
};

exports.getUnconfirmed = async (req, res, next) => {
  try {
    const { year, month } = req.query;
    let y;
    let m;

    if (year !== undefined || month !== undefined) {
      y = parseInt(year, 10);
      m = parseInt(month, 10);
      if (Number.isNaN(y) || Number.isNaN(m) || m < 1 || m > 12) {
        return sendError(res, 400, 'Valori year o month non validi.');
      }
    } else {
      const now = new Date();
      y = now.getUTCFullYear();
      m = now.getUTCMonth() + 1;
    }

    const dates = await attendanceRepository.getUnconfirmedDates({ year: y, month: m });
    return sendSuccess(res, 200, {
      year: y,
      month: m,
      dates
    });
  } catch (error) {
    next(error);
  }
};

exports.removeAttendance = async (req, res, next) => {
  const { date, studentId } = req.params;

  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return sendError(res, 400, "Parametro 'date' mancante o formato non valido (richiesto YYYY-MM-DD).");
  }

  if (!studentId) {
    return sendError(res, 400, "Parametro 'studentId' mancante.");
  }

  try {
    const deleted = await attendanceRepository.deleteAttendance(studentId, date);
    if (deleted) {
      await auditRepository.logAction({
        req,
        entityType: 'ATTENDANCE',
        entityId: `${studentId}_${date}`,
        action: 'DELETE',
        summary: `Rimossa presenza studente ${studentId} per il ${date}`,
        details: { student_id: studentId, date }
      });
    }
    return sendSuccess(res, 200, {
      message: deleted ? 'Presenza rimossa con successo.' : 'Nessuna presenza salvata da rimuovere per questa data.',
      removed: !!deleted
    });
  } catch (error) {
    next(error);
  }
};
