const db = require('../config/database');
const { isItalianHoliday, getEasterSunday } = require('../utils/holidays');

class AfterschoolRepository {
  /**
   * Recupera tutte le assegnazioni dopo scuola con i dati del docente
   */
  async findAll() {
    const query = `
      SELECT a.id, a.user_id, a.hourly_rate, a.notes, a.created_at, a.updated_at,
             u.email,
             COALESCE(u.first_name, u.nome) AS first_name,
             COALESCE(u.last_name, u.cognome) AS last_name,
             u.phone
      FROM afterschool_assignments a
      JOIN users u ON a.user_id = u.id
      ORDER BY COALESCE(u.last_name, u.cognome) ASC, COALESCE(u.first_name, u.nome) ASC
    `;
    const result = await db.query(query);
    return result.rows;
  }

  /**
   * Recupera l'assegnazione dopo scuola per un determinato utente/docente
   */
  async findByUserId(userId) {
    const query = `
      SELECT a.id, a.user_id, a.hourly_rate, a.notes, a.created_at, a.updated_at,
             u.email,
             COALESCE(u.first_name, u.nome) AS first_name,
             COALESCE(u.last_name, u.cognome) AS last_name,
             u.phone
      FROM afterschool_assignments a
      JOIN users u ON a.user_id = u.id
      WHERE a.user_id = $1
    `;
    const result = await db.query(query, [userId]);
    return result.rows.length > 0 ? result.rows[0] : null;
  }

  /**
   * Crea o aggiorna (upsert) la commessa dopo scuola per un utente
   * Vincolo 1 sola commessa per utente gestito da ON CONFLICT (user_id)
   */
  async upsert(userId, hourlyRate, notes = null) {
    const query = `
      INSERT INTO afterschool_assignments (user_id, hourly_rate, notes)
      VALUES ($1, $2, $3)
      ON CONFLICT (user_id)
      DO UPDATE SET
        hourly_rate = EXCLUDED.hourly_rate,
        notes = EXCLUDED.notes,
        updated_at = NOW()
      RETURNING id, user_id, hourly_rate, notes, created_at, updated_at
    `;
    const result = await db.query(query, [
      userId,
      hourlyRate !== undefined && hourlyRate !== null ? Number(hourlyRate) : 0,
      notes || null
    ]);
    return result.rows[0];
  }

  /**
   * Rimuove l'assegnazione della commessa dopo scuola per un utente
   */
  async deleteByUserId(userId) {
    const query = `DELETE FROM afterschool_assignments WHERE user_id = $1 RETURNING id`;
    const result = await db.query(query, [userId]);
    return result.rowCount > 0;
  }

  /**
   * Recupera i turni dei docenti in un intervallo di date [startDate, endDate]
   */
  async findShiftsBetween(startDate, endDate) {
    const query = `
      SELECT ts.id, ts.user_id, ts.shift_date, ts.start_time, ts.end_time, ts.notes,
             ts.created_at, ts.updated_at,
             u.email,
             COALESCE(u.first_name, u.nome) AS first_name,
             COALESCE(u.last_name, u.cognome) AS last_name
      FROM teacher_shifts ts
      JOIN users u ON ts.user_id = u.id
      WHERE ts.shift_date >= $1 AND ts.shift_date <= $2
      ORDER BY ts.shift_date ASC, ts.start_time ASC, COALESCE(u.last_name, u.cognome) ASC
    `;
    const result = await db.query(query, [startDate, endDate]);
    return result.rows;
  }

  /**
   * Crea un nuovo turno insegnante
   */
  async createShift(userId, shiftDate, startTime, endTime, notes = null) {
    const query = `
      INSERT INTO teacher_shifts (user_id, shift_date, start_time, end_time, notes)
      VALUES ($1, $2, $3, $4, $5)
      RETURNING id, user_id, shift_date, start_time, end_time, notes, created_at, updated_at
    `;
    const result = await db.query(query, [userId, shiftDate, startTime, endTime, notes || null]);
    return result.rows[0];
  }

  /**
   * Aggiorna un turno insegnante esistente
   */
  async updateShift(id, userId, shiftDate, startTime, endTime, notes = null) {
    const query = `
      UPDATE teacher_shifts
      SET user_id = COALESCE($2, user_id),
          shift_date = COALESCE($3, shift_date),
          start_time = COALESCE($4, start_time),
          end_time = COALESCE($5, end_time),
          notes = $6,
          updated_at = NOW()
      WHERE id = $1
      RETURNING id, user_id, shift_date, start_time, end_time, notes, created_at, updated_at
    `;
    const result = await db.query(query, [id, userId, shiftDate, startTime, endTime, notes]);
    return result.rows.length > 0 ? result.rows[0] : null;
  }

  /**
   * Elimina un turno per id
   */
  async deleteShift(id) {
    const query = `DELETE FROM teacher_shifts WHERE id = $1 RETURNING id`;
    const result = await db.query(query, [id]);
    return result.rowCount > 0;
  }

  /**
   * Trova un turno per id
   */
  async findShiftById(id) {
    const query = `
      SELECT ts.id, ts.user_id, ts.shift_date, ts.start_time, ts.end_time, ts.notes,
             ts.created_at, ts.updated_at,
             u.email,
             COALESCE(u.first_name, u.nome) AS first_name,
             COALESCE(u.last_name, u.cognome) AS last_name
      FROM teacher_shifts ts
      JOIN users u ON ts.user_id = u.id
      WHERE ts.id = $1
    `;
    const result = await db.query(query, [id]);
    return result.rows.length > 0 ? result.rows[0] : null;
  }

  /**
   * Recupera i bambini del doposcuola per una specifica data:
   * restituisce tutti gli studenti che hanno una riga in attendances per quella data.
   */
  async getStudentsForDate(dateStr) {
    const query = `
      SELECT 
        s.id AS student_id,
        s.nome AS first_name,
        s.cognome AS last_name,
        s.scuola,
        s.giorni_abbonamento,
        a.status,
        COALESCE(a.is_present, false) AS is_present,
        COALESCE(a.canteen_used, false) AS canteen_used,
        COALESCE(a.notes, '') AS notes,
        (a.id IS NOT NULL) AS already_registered,
        COALESCE(a.canteen_used, false) AS has_meal_plan
      FROM students s
      INNER JOIN attendances a ON s.id = a.student_id AND a.date = $1
      ORDER BY s.cognome ASC, s.nome ASC
    `;
    const result = await db.query(query, [dateStr]);
    return result.rows;
  }

  /**
   * Calcola le coppie (prevDate, targetDate) Lun-Ven per la settimana di weekStartDate e la precedente (-7 giorni)
   */
  _getWeekDatePairs(weekStartDate) {
    const d = new Date(weekStartDate + 'T00:00:00Z');
    const dayOfWeek = d.getUTCDay(); // 0=Dom, 1=Lun, ..., 6=Sab
    const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
    const targetMonday = new Date(d);
    targetMonday.setUTCDate(d.getUTCDate() + diffToMonday);

    const pairs = [];
    for (let i = 0; i < 5; i++) {
      const target = new Date(targetMonday);
      target.setUTCDate(targetMonday.getUTCDate() + i);
      const prev = new Date(target);
      prev.setUTCDate(target.getUTCDate() - 7);
      pairs.push({
        prevDate: prev.toISOString().split('T')[0],
        targetDate: target.toISOString().split('T')[0]
      });
    }
    return pairs;
  }

  /**
   * Calcola gli avvisi di sforamento pacchetto mensile per gli studenti interessati nelle date target.
   * Restituisce un record per ogni (student_id, year, month) dove covered_days > 0 e scheduled_days > covered_days.
   */
  async _computePackageWarnings(runner, studentIds, targetDates) {
    if (!studentIds || studentIds.length === 0 || !targetDates || targetDates.length === 0) {
      return [];
    }

    const monthKeys = new Set();
    for (const d of targetDates) {
      const [y, m] = d.split('-');
      monthKeys.add(`${parseInt(y, 10)}-${parseInt(m, 10)}`);
    }

    const warnings = [];
    for (const key of monthKeys) {
      const [year, month] = key.split('-').map(Number);
      const yStr = String(year);
      const mStr = String(month).padStart(2, '0');
      const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
      const monthStart = `${yStr}-${mStr}-01`;
      const monthEnd = `${yStr}-${mStr}-${String(lastDay).padStart(2, '0')}`;

      const covRes = await runner.query(
        `SELECT smt.student_id, s.nome AS first_name, s.cognome AS last_name,
                COALESCE(SUM(smt.covered_days), 0)::int AS covered_days
         FROM student_monthly_tariffs smt
         JOIN students s ON s.id = smt.student_id
         WHERE smt.student_id = ANY($1) AND smt.year = $2 AND smt.month = $3
         GROUP BY smt.student_id, s.nome, s.cognome`,
        [studentIds, year, month]
      );

      const coveredStudents = covRes.rows.filter(r => Number(r.covered_days) > 0);
      if (coveredStudents.length === 0) continue;

      const coveredIds = coveredStudents.map(r => r.student_id);
      const schedRes = await runner.query(
        `SELECT student_id, COUNT(*)::int AS scheduled_days
         FROM attendances
         WHERE student_id = ANY($1)
           AND date >= $2
           AND date <= $3
           AND status IN ('PLANNED', 'PRESENT')
         GROUP BY student_id`,
        [coveredIds, monthStart, monthEnd]
      );
      const schedMap = new Map();
      for (const r of schedRes.rows) {
        schedMap.set(r.student_id, Number(r.scheduled_days || 0));
      }

      for (const stu of coveredStudents) {
        const coveredDays = Number(stu.covered_days);
        const scheduledDays = schedMap.get(stu.student_id) || 0;
        if (scheduledDays > coveredDays) {
          warnings.push({
            student_id: stu.student_id,
            first_name: stu.first_name,
            last_name: stu.last_name,
            year,
            month,
            scheduled_days: scheduledDays,
            covered_days: coveredDays
          });
        }
      }
    }

    return warnings;
  }

  /**
   * Copia gli studenti previsti (attendances) dalla settimana precedente (Lun-Ven),
   * saltando festività italiane e closure_days, senza sovrascrivere record esistenti.
   * Imposta status = 'PLANNED', is_present = false, canteen_used = false, notes = ''.
   */
  async copyStudentsFromPreviousWeek(weekStartDate) {
    const pairs = this._getWeekDatePairs(weekStartDate);
    const targetStart = pairs[0].targetDate;
    const targetEnd = pairs[4].targetDate;

    const closures = await this.findClosuresBetween(targetStart, targetEnd);
    const closureSet = new Set(
      closures.map(c => (typeof c.date === 'string' ? c.date.slice(0, 10) : new Date(c.date).toISOString().slice(0, 10)))
    );

    const client = await db.getPool().connect();
    let insertedCount = 0;
    const skippedDates = [];
    const activeTargetDates = [];
    const affectedStudentIds = new Set();

    try {
      await client.query('BEGIN');

      for (const { prevDate, targetDate } of pairs) {
        if (isItalianHoliday(targetDate) || closureSet.has(targetDate)) {
          skippedDates.push(targetDate);
          continue;
        }
        activeTargetDates.push(targetDate);

        const prevRes = await client.query(
          `SELECT student_id FROM attendances WHERE date = $1`,
          [prevDate]
        );

        for (const row of prevRes.rows) {
          const existingRes = await client.query(
            `SELECT id FROM attendances WHERE student_id = $1 AND date = $2 LIMIT 1`,
            [row.student_id, targetDate]
          );
          if (existingRes.rows.length === 0) {
            await client.query(
              `INSERT INTO attendances (student_id, date, status, is_present, canteen_used, notes)
               VALUES ($1, $2, 'PLANNED', false, false, '')
               ON CONFLICT (student_id, date) DO NOTHING`,
              [row.student_id, targetDate]
            );
            insertedCount++;
            affectedStudentIds.add(row.student_id);
          }
        }
      }

      const packageWarnings = await this._computePackageWarnings(
        client,
        Array.from(affectedStudentIds),
        activeTargetDates
      );

      await client.query('COMMIT');

      return {
        week_start: targetStart,
        previous_week_start: pairs[0].prevDate,
        inserted_count: insertedCount,
        copied_count: insertedCount,
        skipped_dates: skippedDates,
        package_warnings: packageWarnings
      };
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  /**
   * Popola la settimana target (Lun-Ven) a partire dalla settimana tipo (students.giorni_abbonamento),
   * saltando festività italiane e closure_days, senza sovrascrivere record esistenti.
   * Imposta status = 'PLANNED', is_present = false, canteen_used = false, notes = ''.
   */
  async populateTypicalWeekStudents(weekStartDate) {
    const pairs = this._getWeekDatePairs(weekStartDate);
    const targetStart = pairs[0].targetDate;
    const targetEnd = pairs[4].targetDate;

    const closures = await this.findClosuresBetween(targetStart, targetEnd);
    const closureSet = new Set(
      closures.map(c => (typeof c.date === 'string' ? c.date.slice(0, 10) : new Date(c.date).toISOString().slice(0, 10)))
    );

    const client = await db.getPool().connect();
    let insertedCount = 0;
    const skippedDates = [];
    const activeTargetDates = [];
    const affectedStudentIds = new Set();

    try {
      await client.query('BEGIN');

      const studentsRes = await client.query(
        `SELECT id, giorni_abbonamento FROM students`
      );
      const students = studentsRes.rows;

      for (let i = 0; i < pairs.length; i++) {
        const targetDate = pairs[i].targetDate;
        const isoWeekday = i + 1; // 1=Lun .. 5=Ven

        if (isItalianHoliday(targetDate) || closureSet.has(targetDate)) {
          skippedDates.push(targetDate);
          continue;
        }
        activeTargetDates.push(targetDate);

        for (const stu of students) {
          const days = Array.isArray(stu.giorni_abbonamento) ? stu.giorni_abbonamento : [];
          if (!days.includes(isoWeekday)) continue;

          const existingRes = await client.query(
            `SELECT id FROM attendances WHERE student_id = $1 AND date = $2 LIMIT 1`,
            [stu.id, targetDate]
          );
          if (existingRes.rows.length === 0) {
            await client.query(
              `INSERT INTO attendances (student_id, date, status, is_present, canteen_used, notes)
               VALUES ($1, $2, 'PLANNED', false, false, '')
               ON CONFLICT (student_id, date) DO NOTHING`,
              [stu.id, targetDate]
            );
            insertedCount++;
            affectedStudentIds.add(stu.id);
          }
        }
      }

      const packageWarnings = await this._computePackageWarnings(
        client,
        Array.from(affectedStudentIds),
        activeTargetDates
      );

      await client.query('COMMIT');

      return {
        week_start: targetStart,
        inserted_count: insertedCount,
        skipped_dates: skippedDates,
        package_warnings: packageWarnings
      };
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  /**
   * Copia i turni dei docenti (teacher_shifts) dalla settimana precedente (Lun-Ven),
   * saltando festività italiane e closure_days, senza duplicare (user_id, shift_date, start_time, end_time).
   */
  async copyTeachersFromPreviousWeek(weekStartDate) {
    const pairs = this._getWeekDatePairs(weekStartDate);
    const targetStart = pairs[0].targetDate;
    const targetEnd = pairs[4].targetDate;

    const closures = await this.findClosuresBetween(targetStart, targetEnd);
    const closureSet = new Set(
      closures.map(c => (typeof c.date === 'string' ? c.date.slice(0, 10) : new Date(c.date).toISOString().slice(0, 10)))
    );

    let copiedCount = 0;
    const skippedDates = [];

    for (const { prevDate, targetDate } of pairs) {
      if (isItalianHoliday(targetDate) || closureSet.has(targetDate)) {
        skippedDates.push(targetDate);
        continue;
      }

      const prevShiftsRes = await db.query(
        `SELECT user_id, start_time, end_time, notes FROM teacher_shifts WHERE shift_date = $1`,
        [prevDate]
      );

      for (const shift of prevShiftsRes.rows) {
        const existingRes = await db.query(
          `SELECT id FROM teacher_shifts
           WHERE user_id = $1 AND shift_date = $2 AND start_time = $3 AND end_time = $4
           LIMIT 1`,
          [shift.user_id, targetDate, shift.start_time, shift.end_time]
        );

        if (existingRes.rows.length === 0) {
          await db.query(
            `INSERT INTO teacher_shifts (user_id, shift_date, start_time, end_time, notes)
             VALUES ($1, $2, $3, $4, $5)`,
            [shift.user_id, targetDate, shift.start_time, shift.end_time, shift.notes || null]
          );
          copiedCount++;
        }
      }
    }

    return {
      week_start: targetStart,
      previous_week_start: pairs[0].prevDate,
      copied_count: copiedCount,
      skipped_dates: skippedDates
    };
  }

  /**
   * Recupera le date di chiusura straordinarie comprese tra startDate e endDate
   */
  async findClosuresBetween(startDate, endDate) {
    const query = `
      SELECT id, date, title, notes, created_at, updated_at
      FROM closure_days
      WHERE date >= $1 AND date <= $2
      ORDER BY date ASC
    `;
    const result = await db.query(query, [startDate, endDate]);
    return result.rows;
  }

  /**
   * Recupera tutte le date di chiusura (ordinamento cronologico)
   */
  async findAllClosures() {
    const query = `
      SELECT id, date, title, notes, created_at, updated_at
      FROM closure_days
      ORDER BY date DESC
    `;
    const result = await db.query(query);
    return result.rows;
  }

  /**
   * Inserisce o aggiorna una data di chiusura (solo Admin)
   */
  async upsertClosure(date, title, notes = null) {
    const query = `
      INSERT INTO closure_days (date, title, notes)
      VALUES ($1, $2, $3)
      ON CONFLICT (date)
      DO UPDATE SET
        title = EXCLUDED.title,
        notes = EXCLUDED.notes,
        updated_at = NOW()
      RETURNING id, date, title, notes, created_at, updated_at
    `;
    const result = await db.query(query, [date, title, notes || null]);
    return result.rows[0];
  }

  /**
   * Recupera statistiche mensili (presenze PRESENT, giorni coperti da pacchetti, stato alert)
   * per un elenco di studenti in un dato anno/mese.
   */
  async getStudentMonthlyPackageStats(studentIds, year, month) {
    const statsMap = new Map();
    if (!Array.isArray(studentIds) || studentIds.length === 0) {
      return statsMap;
    }

    const y = parseInt(year, 10);
    const m = parseInt(month, 10);
    const monthStr = String(m).padStart(2, '0');
    const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const monthStart = `${y}-${monthStr}-01`;
    const monthEnd = `${y}-${monthStr}-${String(lastDay).padStart(2, '0')}`;

    const presencesRes = await db.query(
      `SELECT student_id, COUNT(*)::int AS days_present
       FROM attendances
       WHERE student_id = ANY($1)
         AND date >= $2
         AND date <= $3
         AND status = 'PRESENT'
       GROUP BY student_id`,
      [studentIds, monthStart, monthEnd]
    );
    const presentByStudent = new Map();
    for (const p of presencesRes.rows) {
      presentByStudent.set(p.student_id, Number(p.days_present || 0));
    }

    const coveredRes = await db.query(
      `SELECT student_id, COALESCE(SUM(covered_days), 0)::int AS covered_days
       FROM student_monthly_tariffs
       WHERE student_id = ANY($1) AND year = $2 AND month = $3
       GROUP BY student_id`,
      [studentIds, y, m]
    );
    const coveredByStudent = new Map();
    for (const c of coveredRes.rows) {
      coveredByStudent.set(c.student_id, Number(c.covered_days || 0));
    }

    for (const sid of studentIds) {
      const daysPresentMonth = presentByStudent.get(sid) || 0;
      const coveredDaysMonth = coveredByStudent.get(sid) || 0;
      let packageAlertState = 'OK';
      if (coveredDaysMonth > 0 && daysPresentMonth > coveredDaysMonth) {
        packageAlertState = 'OVER_PACKAGE';
      } else if (coveredDaysMonth === 0 && daysPresentMonth > 0) {
        packageAlertState = 'NO_PACKAGE';
      }
      statsMap.set(sid, {
        days_present_month: daysPresentMonth,
        covered_days_month: coveredDaysMonth,
        package_alert_state: packageAlertState
      });
    }

    return statsMap;
  }

  /**
   * Precarica in modo idempotente le vacanze scolastiche standard (Natalizie 23/12..05/01
   * e Pasquali Gio..Mar) per l'anno sociale schoolYearStart/(schoolYearStart+1)
   * escludendo weekend e festività nazionali italiane.
   */
  async preloadSchoolHolidays(schoolYearStart) {
    const startYear = parseInt(schoolYearStart, 10);
    const endYear = startYear + 1;
    const candidates = [];

    const addRange = (fromUtc, toUtc, title, notes) => {
      const cur = new Date(fromUtc.getTime());
      while (cur.getTime() <= toUtc.getTime()) {
        const dow = cur.getUTCDay();
        const dateStr = cur.toISOString().slice(0, 10);
        if (dow !== 0 && dow !== 6 && !isItalianHoliday(dateStr)) {
          candidates.push({ date: dateStr, title, notes });
        }
        cur.setUTCDate(cur.getUTCDate() + 1);
      }
    };

    // Vacanze Natalizie: 23/12/Y -> 05/01/(Y+1)
    addRange(
      new Date(Date.UTC(startYear, 11, 23)),
      new Date(Date.UTC(endYear, 0, 5)),
      `Vacanze Natalizie ${startYear}/${endYear}`,
      'Chiusura scolastica natalizia'
    );

    // Vacanze Pasquali: Giovedì Santo (Pasqua - 3gg) -> Martedì dopo Pasquetta (Pasqua + 2gg)
    const easter = getEasterSunday(endYear);
    const easterThu = new Date(easter.getTime());
    easterThu.setUTCDate(easter.getUTCDate() - 3);
    const easterTue = new Date(easter.getTime());
    easterTue.setUTCDate(easter.getUTCDate() + 2);
    addRange(
      easterThu,
      easterTue,
      `Vacanze Pasquali ${endYear}`,
      'Chiusura scolastica pasquale'
    );

    const candidateDates = candidates.map(c => c.date);
    const minCandidate = candidateDates[0];
    const maxCandidate = candidateDates[candidateDates.length - 1];
    const existingRes = await db.query(
      `SELECT date FROM closure_days WHERE date >= $1 AND date <= $2`,
      [minCandidate, maxCandidate]
    );
    const existingSet = new Set(
      existingRes.rows.map(r => (typeof r.date === 'string' ? r.date.slice(0, 10) : new Date(r.date).toISOString().slice(0, 10)))
    );

    const inserted = [];
    for (const item of candidates) {
      if (existingSet.has(item.date)) continue;
      const res = await db.query(
        `INSERT INTO closure_days (date, title, notes)
         VALUES ($1, $2, $3)
         ON CONFLICT (date) DO NOTHING
         RETURNING id, date, title, notes`,
        [item.date, item.title, item.notes]
      );
      if (res.rows.length > 0) {
        inserted.push({
          ...res.rows[0],
          date: typeof res.rows[0].date === 'string'
            ? res.rows[0].date.slice(0, 10)
            : new Date(res.rows[0].date).toISOString().slice(0, 10)
        });
      }
    }

    return {
      school_year_start: startYear,
      school_year: `${startYear}/${endYear}`,
      total_candidate_days: candidates.length,
      inserted_count: inserted.length,
      skipped_count: candidates.length - inserted.length,
      inserted
    };
  }

  /**
   * Elimina una data di chiusura per id
   */
  async deleteClosure(id) {
    const query = `DELETE FROM closure_days WHERE id = $1 RETURNING id`;
    const result = await db.query(query, [id]);
    return result.rowCount > 0;
  }

  /**
   * Recupera le note spese del doposcuola con filtro opzionale su range date e categoria
   */
  async findExpenses({ fromDate, toDate, category } = {}) {
    const params = [];
    const conditions = [];

    if (fromDate) {
      params.push(fromDate);
      conditions.push(`e.expense_date >= $${params.length}`);
    }
    if (toDate) {
      params.push(toDate);
      conditions.push(`e.expense_date <= $${params.length}`);
    }
    if (category && (category === 'MENSA' || category === 'ALTRO')) {
      params.push(category);
      conditions.push(`e.category = $${params.length}`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const query = `
      SELECT e.id, e.expense_date, e.category, e.amount, e.description, e.receipt_reference,
             e.created_by, e.created_at, e.updated_at,
             COALESCE(u.first_name, u.nome) AS creator_first_name,
             COALESCE(u.last_name, u.cognome) AS creator_last_name
      FROM afterschool_expenses e
      LEFT JOIN users u ON e.created_by = u.id
      ${whereClause}
      ORDER BY e.expense_date DESC, e.created_at DESC
    `;
    const result = await db.query(query, params);
    return result.rows.map(row => ({
      id: row.id,
      expense_date: typeof row.expense_date === 'string'
        ? row.expense_date.slice(0, 10)
        : new Date(row.expense_date).toISOString().slice(0, 10),
      category: row.category,
      amount: Number(row.amount || 0),
      description: row.description || '',
      receipt_reference: row.receipt_reference || null,
      created_by: row.created_by || null,
      created_by_name: row.creator_first_name
        ? `${row.creator_first_name} ${row.creator_last_name || ''}`.trim()
        : null,
      created_at: row.created_at,
      updated_at: row.updated_at
    }));
  }

  /**
   * Recupera una singola nota spesa per id
   */
  async findExpenseById(id) {
    const query = `
      SELECT e.id, e.expense_date, e.category, e.amount, e.description, e.receipt_reference,
             e.created_by, e.created_at, e.updated_at,
             COALESCE(u.first_name, u.nome) AS creator_first_name,
             COALESCE(u.last_name, u.cognome) AS creator_last_name
      FROM afterschool_expenses e
      LEFT JOIN users u ON e.created_by = u.id
      WHERE e.id = $1
    `;
    const result = await db.query(query, [id]);
    if (result.rows.length === 0) return null;
    const row = result.rows[0];
    return {
      id: row.id,
      expense_date: typeof row.expense_date === 'string'
        ? row.expense_date.slice(0, 10)
        : new Date(row.expense_date).toISOString().slice(0, 10),
      category: row.category,
      amount: Number(row.amount || 0),
      description: row.description || '',
      receipt_reference: row.receipt_reference || null,
      created_by: row.created_by || null,
      created_by_name: row.creator_first_name
        ? `${row.creator_first_name} ${row.creator_last_name || ''}`.trim()
        : null,
      created_at: row.created_at,
      updated_at: row.updated_at
    };
  }

  /**
   * Crea una nuova nota spesa per il doposcuola
   */
  async createExpense({ expense_date, category, amount, description = '', receipt_reference = null, created_by = null }) {
    const query = `
      INSERT INTO afterschool_expenses (expense_date, category, amount, description, receipt_reference, created_by)
      VALUES ($1, $2, $3, $4, $5, $6)
      RETURNING id
    `;
    const result = await db.query(query, [
      expense_date,
      category,
      Number(amount),
      description || '',
      receipt_reference || null,
      created_by || null
    ]);
    return this.findExpenseById(result.rows[0].id);
  }

  /**
   * Aggiorna una nota spesa esistente
   */
  async updateExpense(id, { expense_date, category, amount, description, receipt_reference }) {
    const hasReceiptRef = receipt_reference !== undefined;
    const query = `
      UPDATE afterschool_expenses
      SET expense_date = COALESCE($2, expense_date),
          category = COALESCE($3, category),
          amount = COALESCE($4, amount),
          description = COALESCE($5, description),
          receipt_reference = CASE WHEN $6::boolean THEN $7 ELSE receipt_reference END,
          updated_at = NOW()
      WHERE id = $1
      RETURNING id
    `;
    const result = await db.query(query, [
      id,
      expense_date || null,
      category || null,
      amount !== undefined && amount !== null ? Number(amount) : null,
      description !== undefined ? description : null,
      hasReceiptRef,
      hasReceiptRef ? (receipt_reference || null) : null
    ]);
    if (result.rows.length === 0) return null;
    return this.findExpenseById(id);
  }

  /**
   * Elimina una nota spesa per id
   */
  async deleteExpense(id) {
    const query = `DELETE FROM afterschool_expenses WHERE id = $1 RETURNING id`;
    const result = await db.query(query, [id]);
    return result.rowCount > 0;
  }
}

module.exports = new AfterschoolRepository();



