const afterschoolRepository = require('../repositories/afterschoolRepository');
const userRepository = require('../repositories/userRepository');
const { sendSuccess, sendError } = require('../utils/responseFormat');
const { getItalianHoliday, isItalianHoliday } = require('../utils/holidays');
const { getUserGroups } = require('../middlewares/authMiddleware');

/**
 * Controller per la commessa speciale dopo scuola.
 * Accessibile SOLO ad ADMIN e OFFICE (protetto da RBAC e middleware).
 */
class AfterschoolController {
  /**
   * GET /api/afterschool/assignments
   * Lista tutti i docenti assegnati al doposcuola con la relativa tariffa
   */
  async listAssignments(req, res) {
    try {
      const assignments = await afterschoolRepository.findAll();
      return sendSuccess(res, 200, assignments);
    } catch (error) {
      console.error('Errore in listAssignments dopo scuola:', error);
      return sendError(res, 500, 'Errore nel recupero delle assegnazioni dopo scuola.');
    }
  }

  /**
   * GET /api/afterschool/assignments/:userId
   * Dettaglio assegnazione doposcuola di un singolo docente
   */
  async getAssignmentByUser(req, res) {
    try {
      const { userId } = req.params;
      const assignment = await afterschoolRepository.findByUserId(userId);
      return sendSuccess(res, 200, assignment || null);
    } catch (error) {
      console.error('Errore in getAssignmentByUser dopo scuola:', error);
      return sendError(res, 500, 'Errore nel recupero dell\'assegnazione dopo scuola.');
    }
  }

  /**
   * POST /api/afterschool/assignments
   * Assegna o aggiorna la commessa dopo scuola per un docente
   * Payload: { user_id, hourly_rate, notes }
   */
  async assignAfterschool(req, res) {
    try {
      const { user_id, hourly_rate, notes } = req.body;

      if (!user_id) {
        return sendError(res, 400, 'user_id obbligatorio per l\'assegnazione del doposcuola.');
      }

      if (hourly_rate === undefined || hourly_rate === null || isNaN(Number(hourly_rate)) || Number(hourly_rate) < 0) {
        return sendError(res, 400, 'Tariffa oraria non valida o non specificata.');
      }

      const user = await userRepository.findById(user_id);
      if (!user) {
        return sendError(res, 404, 'Utente docente non trovato.');
      }

      // Verifica che l'utente abbia il ruolo TEACHER
      const userGroups = user.groups || [];
      if (!userGroups.includes('TEACHER')) {
        return sendError(res, 400, 'La commessa dopo scuola può essere assegnata esclusivamente a utenti di tipo TEACHER.');
      }

      const assignment = await afterschoolRepository.upsert(user_id, Number(hourly_rate), notes);
      return sendSuccess(res, 200, assignment);
    } catch (error) {
      console.error('Errore in assignAfterschool:', error);
      return sendError(res, 500, 'Errore nell\'assegnazione della commessa dopo scuola.');
    }
  }

  /**
   * DELETE /api/afterschool/assignments/:userId
   * Rimuove la commessa dopo scuola da un docente
   */
  async removeAssignment(req, res) {
    try {
      const { userId } = req.params;
      const deleted = await afterschoolRepository.deleteByUserId(userId);
      if (!deleted) {
        return sendError(res, 404, 'Nessuna assegnazione dopo scuola trovata per questo docente.');
      }

      return sendSuccess(res, 200, { message: 'Assegnazione dopo scuola rimossa con successo.' });
    } catch (error) {
      console.error('Errore in removeAssignment dopo scuola:', error);
      return sendError(res, 500, 'Errore nella rimozione dell\'assegnazione dopo scuola.');
    }
  }

  /**
   * GET /api/afterschool/week-summary?startDate=YYYY-MM-DD (o start_date=YYYY-MM-DD)
   * Accessibile a ADMIN, OFFICE e TEACHER.
   * Restituisce la settimana lavorativa Lun-Ven con turni dei teacher, studenti attesi,
   * conteggi 3-stati e missing_teacher_warning. Per TEACHER, i giorni off-shift nascondono i dettagli dei minori.
   */
  async getWeekSummary(req, res) {
    try {
      const startDate = req.query.startDate || req.query.start_date;
      if (!startDate || !/^\d{4}-\d{2}-\d{2}$/.test(startDate)) {
        return sendError(res, 400, "Parametro 'startDate' mancante o non valido (YYYY-MM-DD).");
      }

      const userGroups = getUserGroups(req.user);
      const isTeacherOnly = userGroups.length > 0 && !userGroups.includes('ADMIN') && !userGroups.includes('OFFICE') && userGroups.includes('TEACHER');

      // Calcola il lunedì della settimana
      const d = new Date(startDate + 'T00:00:00Z');
      const dayOfWeek = d.getUTCDay(); // 0=Dom, 1=Lun, ..., 6=Sab
      const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
      const monday = new Date(d);
      monday.setUTCDate(d.getUTCDate() + diffToMonday);

      const days = [];
      const dayNames = ['Lunedì', 'Martedì', 'Mercoledì', 'Giovedì', 'Venerdì'];

      for (let i = 0; i < 5; i++) {
        const cur = new Date(monday);
        cur.setUTCDate(monday.getUTCDate() + i);
        const dateStr = cur.toISOString().split('T')[0];
        days.push({
          date: dateStr,
          day_name: dayNames[i],
          shifts: [],
          students: [],
          total_teacher_hours: 0,
          expected_students_count: 0,
          present_count: 0,
          absent_count: 0,
          unconfirmed_count: 0,
          meals_count: 0,
          missing_teacher_warning: false
        });
      }

      const weekStartStr = days[0].date;
      const weekEndStr = days[4].date;

      // 1. Recupera turni docenti per l'intervallo
      const shifts = await afterschoolRepository.findShiftsBetween(weekStartStr, weekEndStr);

      // Recupera chiusure straordinarie dell'intervallo
      const closures = await afterschoolRepository.findClosuresBetween(weekStartStr, weekEndStr);
      const closuresByDate = {};
      for (const c of closures) {
        const cDate = typeof c.date === 'string' ? c.date.split('T')[0] : new Date(c.date).toISOString().split('T')[0];
        closuresByDate[cDate] = c;
      }

      // Mappa turni per data
      const shiftsByDate = {};
      for (const s of shifts) {
        const sDate = typeof s.shift_date === 'string' ? s.shift_date.split('T')[0] : new Date(s.shift_date).toISOString().split('T')[0];
        if (!shiftsByDate[sDate]) shiftsByDate[sDate] = [];
        
        // Calcola durata in ore
        let hours = 0;
        if (s.start_time && s.end_time) {
          const [sh, sm] = s.start_time.split(':').map(Number);
          const [eh, em] = s.end_time.split(':').map(Number);
          hours = Math.max(0, (eh * 60 + em - (sh * 60 + sm)) / 60);
        }

        shiftsByDate[sDate].push({
          id: s.id,
          user_id: s.user_id,
          shift_date: sDate,
          first_name: s.first_name,
          last_name: s.last_name,
          email: s.email,
          start_time: s.start_time ? s.start_time.substring(0, 5) : '',
          end_time: s.end_time ? s.end_time.substring(0, 5) : '',
          hours: Number(hours.toFixed(2)),
          notes: s.notes || ''
        });
      }


      // 2. Per ciascun giorno recupera studenti previsti, chiusure e festività nazionali
      const monthStatsCache = new Map();
      for (const day of days) {
        day.closure = closuresByDate[day.date] || null;
        day.holiday = getItalianHoliday(day.date);
        day.shifts = shiftsByDate[day.date] || [];
        day.total_teacher_hours = Number(day.shifts.reduce((acc, sh) => acc + (sh.hours || 0), 0).toFixed(2));

        const students = await afterschoolRepository.getStudentsForDate(day.date);
        let mappedStudents = students.map(st => {
          const status = ['PLANNED', 'PRESENT', 'ABSENT'].includes(st.status)
            ? st.status
            : (st.is_present ? 'PRESENT' : 'PLANNED');
          const isPresent = status === 'PRESENT';
          const canteenUsed = isPresent ? !!st.canteen_used : false;
          return {
            student_id: st.student_id,
            first_name: st.first_name,
            last_name: st.last_name,
            school: st.scuola || '',
            status,
            is_present: isPresent,
            has_meal: canteenUsed,
            canteen_used: canteenUsed,
            already_registered: !!st.already_registered
          };
        });

        if (day.closure || isItalianHoliday(day.date)) {
          mappedStudents = mappedStudents.filter(st => st.already_registered === true);
        }

        day.expected_students_count = mappedStudents.length;
        day.present_count = mappedStudents.filter(st => st.status === 'PRESENT').length;
        day.absent_count = mappedStudents.filter(st => st.status === 'ABSENT').length;
        day.unconfirmed_count = mappedStudents.filter(st => st.status === 'PLANNED').length;
        day.meals_count = mappedStudents.filter(st => st.canteen_used).length;
        day.missing_teacher_warning = mappedStudents.length > 0 && day.shifts.length === 0;

        const hasShift = isTeacherOnly
          ? day.shifts.some(sh => String(sh.user_id) === String(req.user?.id))
          : true;
        day.has_shift = hasShift;

        if (hasShift && mappedStudents.length > 0) {
          const [dYear, dMonth] = day.date.split('-').map(Number);
          const cacheKey = `${dYear}-${dMonth}`;
          if (!monthStatsCache.has(cacheKey)) {
            monthStatsCache.set(cacheKey, new Map());
          }
          const monthCache = monthStatsCache.get(cacheKey);
          const missingIds = mappedStudents
            .map(st => st.student_id)
            .filter(sid => !monthCache.has(sid));
          if (missingIds.length > 0) {
            const fetchedStats = await afterschoolRepository.getStudentMonthlyPackageStats(missingIds, dYear, dMonth);
            for (const [sid, val] of fetchedStats.entries()) {
              monthCache.set(sid, val);
            }
          }

          mappedStudents = mappedStudents.map(st => {
            const stats = monthCache.get(st.student_id) || {
              days_present_month: 0,
              covered_days_month: 0,
              package_alert_state: 'OK'
            };
            const alertState = isTeacherOnly && stats.package_alert_state === 'NO_PACKAGE'
              ? 'OK'
              : stats.package_alert_state;
            return {
              ...st,
              days_present_month: stats.days_present_month,
              covered_days_month: stats.covered_days_month,
              package_alert_state: alertState
            };
          });
        }

        day.students = hasShift ? mappedStudents : [];
      }

      return sendSuccess(res, 200, {
        week_start: weekStartStr,
        week_end: weekEndStr,
        days
      });
    } catch (error) {
      console.error('Errore in getWeekSummary doposcuola:', error);
      return sendError(res, 500, 'Errore nel recupero della vista settimanale doposcuola.');
    }
  }


  /**
   * POST /api/afterschool/shifts
   * Solo ADMIN e OFFICE
   */
  async createShift(req, res) {
    try {
      const { user_id, shift_date, start_time, end_time, notes } = req.body;

      if (!user_id || !shift_date || !start_time || !end_time) {
        return sendError(res, 400, 'Campi obbligatori: user_id, shift_date, start_time, end_time.');
      }

      if (!/^\d{4}-\d{2}-\d{2}$/.test(shift_date)) {
        return sendError(res, 400, 'Formato shift_date non valido (richiesto YYYY-MM-DD).');
      }

      if (start_time >= end_time) {
        return sendError(res, 400, "L'orario di inizio deve essere precedente all'orario di fine.");
      }

      const user = await userRepository.findById(user_id);
      if (!user) {
        return sendError(res, 404, 'Docente/utente non trovato.');
      }

      const shift = await afterschoolRepository.createShift(user_id, shift_date, start_time, end_time, notes);
      const fullShift = await afterschoolRepository.findShiftById(shift.id);

      return sendSuccess(res, 201, fullShift || shift);
    } catch (error) {
      console.error('Errore in createShift doposcuola:', error);
      return sendError(res, 500, 'Errore durante la creazione del turno insegnante.');
    }
  }

  /**
   * PUT /api/afterschool/shifts/:id
   * Solo ADMIN e OFFICE
   */
  async updateShift(req, res) {
    try {
      const { id } = req.params;
      const { user_id, shift_date, start_time, end_time, notes } = req.body;

      if (start_time && end_time && start_time >= end_time) {
        return sendError(res, 400, "L'orario di inizio deve essere precedente all'orario di fine.");
      }

      const updated = await afterschoolRepository.updateShift(id, user_id, shift_date, start_time, end_time, notes);
      if (!updated) {
        return sendError(res, 404, 'Turno non trovato.');
      }

      const fullShift = await afterschoolRepository.findShiftById(updated.id);
      return sendSuccess(res, 200, fullShift || updated);
    } catch (error) {
      console.error('Errore in updateShift doposcuola:', error);
      return sendError(res, 500, 'Errore durante l\'aggiornamento del turno insegnante.');
    }
  }

  /**
   * DELETE /api/afterschool/shifts/:id
   * Solo ADMIN e OFFICE
   */
  async deleteShift(req, res) {
    try {
      const { id } = req.params;
      const deleted = await afterschoolRepository.deleteShift(id);
      if (!deleted) {
        return sendError(res, 404, 'Turno non trovato.');
      }

      return sendSuccess(res, 200, { message: 'Turno eliminato con successo.' });
    } catch (error) {
      console.error('Errore in deleteShift doposcuola:', error);
      return sendError(res, 500, 'Errore durante l\'eliminazione del turno insegnante.');
    }
  }

  /**
   * GET /api/afterschool/closures
   * Lista tutte le date di chiusura (accessibile a tutti gli autenticati o Admin/Office)
   */
  async listClosures(req, res) {
    try {
      const closures = await afterschoolRepository.findAllClosures();
      return sendSuccess(res, 200, closures);
    } catch (error) {
      console.error('Errore in listClosures doposcuola:', error);
      return sendError(res, 500, 'Errore nel recupero delle date di chiusura.');
    }
  }

  /**
   * POST /api/afterschool/closures
   * ADMIN e OFFICE
   */
  async createClosure(req, res) {
    try {
      const { date, title, notes } = req.body;

      if (!date || !title) {
        return sendError(res, 400, 'Data e titolo sono obbligatori.');
      }

      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        return sendError(res, 400, 'Formato date non valido (richiesto YYYY-MM-DD).');
      }

      const closure = await afterschoolRepository.upsertClosure(date, title.trim(), notes ? notes.trim() : null);
      return sendSuccess(res, 201, closure);
    } catch (error) {
      console.error('Errore in createClosure doposcuola:', error);
      return sendError(res, 500, 'Errore durante il salvataggio della data di chiusura.');
    }
  }

  /**
   * DELETE /api/afterschool/closures/:id
   * ADMIN e OFFICE
   */
  async deleteClosure(req, res) {
    try {
      const { id } = req.params;
      const deleted = await afterschoolRepository.deleteClosure(id);
      if (!deleted) {
        return sendError(res, 404, 'Data di chiusura non trovata.');
      }

      return sendSuccess(res, 200, { message: 'Data di chiusura rimossa con successo.' });
    } catch (error) {
      console.error('Errore in deleteClosure doposcuola:', error);
      return sendError(res, 500, 'Errore durante la rimozione della data di chiusura.');
    }
  }

  /**
   * POST /api/afterschool/closures/preload-school-holidays
   * ADMIN e OFFICE
   */
  async preloadSchoolHolidays(req, res) {
    try {
      const { school_year_start } = req.body || {};
      let startYear;
      if (school_year_start !== undefined && school_year_start !== null && school_year_start !== '') {
        startYear = parseInt(school_year_start, 10);
        if (Number.isNaN(startYear) || startYear < 2000 || startYear > 2100) {
          return sendError(res, 400, "Parametro 'school_year_start' non valido.");
        }
      } else {
        const now = new Date();
        startYear = (now.getUTCMonth() + 1) >= 10 ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
      }

      const result = await afterschoolRepository.preloadSchoolHolidays(startYear);
      return sendSuccess(res, 200, result);
    } catch (error) {
      console.error('Errore in preloadSchoolHolidays doposcuola:', error);
      return sendError(res, 500, 'Errore durante il precaricamento delle vacanze scolastiche.');
    }
  }

  /**
   * GET /api/afterschool/expenses?year=YYYY&month=MM&category=MENSA|ALTRO
   * (oppure ?from=YYYY-MM-DD&to=YYYY-MM-DD)
   * Lista le note spese del doposcuola con riepilogo totali per Mensa e Altro
   */
  async listExpenses(req, res) {
    try {
      const { year, month, category } = req.query;
      let { from, to } = req.query;

      if (year !== undefined && month !== undefined) {
        const y = parseInt(year, 10);
        const m = parseInt(month, 10);
        if (isNaN(y) || isNaN(m) || m < 1 || m > 12) {
          return sendError(res, 400, "Valori 'year' o 'month' non validi (month: 1-12).");
        }
        from = `${y}-${String(m).padStart(2, '0')}-01`;
        const lastDay = new Date(y, m, 0).getDate();
        to = `${y}-${String(m).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
      }

      const expenses = await afterschoolRepository.findExpenses({
        fromDate: from,
        toDate: to,
        category: category ? String(category).toUpperCase() : undefined
      });

      let totalMensa = 0;
      let totalAltro = 0;
      for (const exp of expenses) {
        if (exp.category === 'MENSA') {
          totalMensa += Number(exp.amount || 0);
        } else {
          totalAltro += Number(exp.amount || 0);
        }
      }

      return sendSuccess(res, 200, {
        summary: {
          total_mensa: Number(totalMensa.toFixed(2)),
          total_altro: Number(totalAltro.toFixed(2)),
          total_expenses: Number((totalMensa + totalAltro).toFixed(2)),
          count: expenses.length
        },
        expenses
      });
    } catch (error) {
      console.error('Errore in listExpenses doposcuola:', error);
      return sendError(res, 500, 'Errore nel recupero delle note spese dopo scuola.');
    }
  }

  /**
   * POST /api/afterschool/expenses
   * Crea una nuova nota spesa doposcuola (Mensa o Altro)
   */
  async createExpense(req, res) {
    try {
      const { expense_date, category, amount, description, receipt_reference } = req.body;

      if (!expense_date || !/^\d{4}-\d{2}-\d{2}$/.test(expense_date)) {
        return sendError(res, 400, "Campo 'expense_date' obbligatorio nel formato YYYY-MM-DD.");
      }

      const normCategory = category ? String(category).toUpperCase().trim() : '';
      if (normCategory !== 'MENSA' && normCategory !== 'ALTRO') {
        return sendError(res, 400, "Campo 'category' obbligatorio ('MENSA' oppure 'ALTRO').");
      }

      const numAmount = Number(amount);
      if (amount === undefined || amount === null || isNaN(numAmount) || numAmount <= 0) {
        return sendError(res, 400, "Campo 'amount' (valore in euro) obbligatorio e maggiore di 0.");
      }

      const normalizedReceipt = receipt_reference !== undefined && receipt_reference !== null
        ? String(receipt_reference).trim()
        : null;
      if (normalizedReceipt && normalizedReceipt.length > 120) {
        return sendError(res, 400, 'receipt_reference non può superare 120 caratteri.');
      }

      const createdBy = req.user?.id || null;
      const created = await afterschoolRepository.createExpense({
        expense_date,
        category: normCategory,
        amount: Number(numAmount.toFixed(2)),
        description: description ? String(description).trim() : '',
        receipt_reference: normalizedReceipt || null,
        created_by: createdBy
      });

      return sendSuccess(res, 201, created);
    } catch (error) {
      console.error('Errore in createExpense doposcuola:', error);
      return sendError(res, 500, 'Errore durante la creazione della nota spesa.');
    }
  }

  /**
   * PUT /api/afterschool/expenses/:id
   * Aggiorna una nota spesa esistente
   */
  async updateExpense(req, res) {
    try {
      const { id } = req.params;
      const { expense_date, category, amount, description, receipt_reference } = req.body;

      if (expense_date !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(expense_date)) {
        return sendError(res, 400, "Formato 'expense_date' non valido (richiesto YYYY-MM-DD).");
      }

      let normCategory = undefined;
      if (category !== undefined) {
        normCategory = String(category).toUpperCase().trim();
        if (normCategory !== 'MENSA' && normCategory !== 'ALTRO') {
          return sendError(res, 400, "Valore 'category' non valido ('MENSA' oppure 'ALTRO').");
        }
      }

      let parsedAmount = undefined;
      if (amount !== undefined && amount !== null) {
        const numAmount = Number(amount);
        if (isNaN(numAmount) || numAmount <= 0) {
          return sendError(res, 400, "Il valore in euro ('amount') deve essere maggiore di 0.");
        }
        parsedAmount = Number(numAmount.toFixed(2));
      }

      let normalizedReceipt = undefined;
      if (receipt_reference !== undefined) {
        normalizedReceipt = receipt_reference === null ? null : (String(receipt_reference).trim() || null);
        if (normalizedReceipt && normalizedReceipt.length > 120) {
          return sendError(res, 400, 'receipt_reference non può superare 120 caratteri.');
        }
      }

      const updated = await afterschoolRepository.updateExpense(id, {
        expense_date,
        category: normCategory,
        amount: parsedAmount,
        description: description !== undefined ? String(description).trim() : undefined,
        receipt_reference: normalizedReceipt
      });

      if (!updated) {
        return sendError(res, 404, 'Nota spesa non trovata.');
      }

      return sendSuccess(res, 200, updated);
    } catch (error) {
      console.error('Errore in updateExpense doposcuola:', error);
      return sendError(res, 500, "Errore durante l'aggiornamento della nota spesa.");
    }
  }

  /**
   * POST /api/afterschool/copy-previous-students
   * Copia gli studenti previsti (attendances) dalla settimana precedente
   * Payload: { weekStartDate: 'YYYY-MM-DD' } (o { week_start: 'YYYY-MM-DD' })
   */
  async copyPreviousStudents(req, res) {
    try {
      const weekStartDate = req.body.weekStartDate || req.body.week_start;
      if (!weekStartDate || !/^\d{4}-\d{2}-\d{2}$/.test(weekStartDate)) {
        return sendError(res, 400, "Campo 'weekStartDate' obbligatorio nel formato YYYY-MM-DD.");
      }

      const result = await afterschoolRepository.copyStudentsFromPreviousWeek(weekStartDate);
      return sendSuccess(res, 200, result);
    } catch (error) {
      console.error('Errore in copyPreviousStudents:', error);
      return sendError(res, 500, 'Errore durante la copia degli studenti dalla settimana precedente.');
    }
  }

  /**
   * POST /api/afterschool/populate-typical-week
   * Popola la settimana target a partire dalla settimana tipo (students.giorni_abbonamento)
   * Payload: { week_start: 'YYYY-MM-DD' } (o { weekStartDate: 'YYYY-MM-DD' })
   */
  async populateTypicalWeek(req, res) {
    try {
      const weekStart = req.body.week_start || req.body.weekStartDate;
      if (!weekStart || !/^\d{4}-\d{2}-\d{2}$/.test(weekStart)) {
        return sendError(res, 400, "Campo 'week_start' obbligatorio nel formato YYYY-MM-DD.");
      }

      const result = await afterschoolRepository.populateTypicalWeekStudents(weekStart);
      return sendSuccess(res, 200, result);
    } catch (error) {
      console.error('Errore in populateTypicalWeek:', error);
      return sendError(res, 500, 'Errore durante il popolamento della settimana tipo.');
    }
  }

  /**
   * POST /api/afterschool/copy-previous-teachers
   * Copia i turni dei docenti dalla settimana precedente
   * Payload: { weekStartDate: 'YYYY-MM-DD' }
   */
  async copyPreviousTeachers(req, res) {
    try {
      const { weekStartDate } = req.body;
      if (!weekStartDate || !/^\d{4}-\d{2}-\d{2}$/.test(weekStartDate)) {
        return sendError(res, 400, "Campo 'weekStartDate' obbligatorio nel formato YYYY-MM-DD.");
      }

      const result = await afterschoolRepository.copyTeachersFromPreviousWeek(weekStartDate);
      return sendSuccess(res, 200, result);
    } catch (error) {
      console.error('Errore in copyPreviousTeachers:', error);
      return sendError(res, 500, 'Errore durante la copia dei turni docenti dalla settimana precedente.');
    }
  }

  /**
   * DELETE /api/afterschool/expenses/:id
   * Elimina una nota spesa
   */
  async deleteExpense(req, res) {
    try {
      const { id } = req.params;
      const deleted = await afterschoolRepository.deleteExpense(id);
      if (!deleted) {
        return sendError(res, 404, 'Nota spesa non trovata.');
      }

      return sendSuccess(res, 200, { message: 'Nota spesa eliminata con successo.' });
    } catch (error) {
      console.error('Errore in deleteExpense doposcuola:', error);
      return sendError(res, 500, "Errore durante l'eliminazione della nota spesa.");
    }
  }
}

module.exports = new AfterschoolController();


