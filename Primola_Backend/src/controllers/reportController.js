const db = require('../config/database');
const { sendSuccess, sendError } = require('../utils/responseFormat');
const { isItalianHoliday } = require('../utils/holidays');

const formatDateStr = (val) => {
  if (val === undefined) return undefined;
  if (val === null) return null;
  if (typeof val === 'string') return val.slice(0, 10);
  if (val instanceof Date) return val.toISOString().slice(0, 10);
  return String(val).slice(0, 10);
};

exports.getDailyReport = async (req, res, next) => {
  const date = req.query.date;

  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return sendError(res, 400, "Parametro 'date' mancante o formato non valido (richiesto YYYY-MM-DD).");
  }

  const client = await db.getPool().connect();

  try {
    const statsQuery = `
      SELECT 
        (SELECT COUNT(*) FROM attendances WHERE date = $1 AND NOT EXISTS (SELECT 1 FROM closure_days WHERE date = $1)) AS total_expected,
        COUNT(CASE WHEN status = 'PRESENT' THEN 1 END) AS total_present,
        COUNT(CASE WHEN status = 'ABSENT' THEN 1 END) AS total_absent
      FROM attendances
      WHERE date = $1;
    `;

    const absenteesQuery = `
      SELECT 
        s.id AS student_id,
        s.nome AS first_name,
        s.cognome AS last_name,
        s.scuola,
        t.nome AS tutor_first_name,
        t.cognome AS tutor_last_name,
        t.telefono AS tutor_phone,
        COALESCE(t.email, '') AS tutor_email
      FROM attendances a
      JOIN students s ON a.student_id = s.id
      LEFT JOIN (
        SELECT DISTINCT ON (student_id) student_id, nome, cognome, telefono, email
        FROM tutors
        ORDER BY student_id, is_main_contact DESC, created_at ASC
      ) t ON t.student_id = s.id
      WHERE a.date = $1 
        AND a.status = 'ABSENT';
    `;

    const allAttendancesQuery = `
      SELECT 
        a.id AS attendance_id,
        a.date,
        s.id AS student_id,
        s.nome AS first_name,
        s.cognome AS last_name,
        s.scuola,
        a.is_present,
        a.status,
        a.canteen_used,
        COALESCE(a.notes, '') AS notes,
        a.created_at,
        a.updated_at,
        t.nome AS tutor_first_name,
        t.cognome AS tutor_last_name,
        t.telefono AS tutor_phone
      FROM attendances a
      JOIN students s ON a.student_id = s.id
      LEFT JOIN (
        SELECT DISTINCT ON (student_id) student_id, nome, cognome, telefono, email
        FROM tutors
        ORDER BY student_id, is_main_contact DESC, created_at ASC
      ) t ON t.student_id = s.id
      WHERE a.date = $1
      ORDER BY s.cognome ASC, s.nome ASC;
    `;

    const statsResult = await client.query(statsQuery, [date]);
    const absenteesResult = await client.query(absenteesQuery, [date]);
    const allAttendancesResult = await client.query(allAttendancesQuery, [date]);

    const statsRow = statsResult.rows[0];
    const rawTotalExpected = Array.isArray(statsRow?.total_expected)
      ? statsRow.total_expected[0]
      : statsRow?.total_expected;
    const totalExpected = isItalianHoliday(date) ? 0 : parseInt(rawTotalExpected || 0, 10);

    const responseData = {
      date: date,
      statistics: {
        totalExpected,
        present: parseInt(statsRow?.total_present || 0, 10),
        extraPresent: 0,
        absent: parseInt(statsRow?.total_absent || 0, 10),
        excused: 0,
        totalInserted: allAttendancesResult.rows.length
      },
      allAttendances: allAttendancesResult.rows.map(row => ({
        attendance_id: row.attendance_id,
        date: formatDateStr(row.date),
        student_id: row.student_id,
        first_name: row.first_name,
        last_name: row.last_name,
        studentName: `${row.first_name} ${row.last_name}`,
        school: row.scuola || '',
        is_present: row.status ? row.status === 'PRESENT' : !!row.is_present,
        status: row.status || (row.is_present ? 'PRESENT' : 'ABSENT'),
        is_absent_justified: false,
        canteen_used: !!row.canteen_used,
        is_extra: false,
        notes: row.notes || '',
        created_at: row.created_at,
        updated_at: row.updated_at,
        tutor_name: row.tutor_first_name ? `${row.tutor_first_name} ${row.tutor_last_name}` : 'N/D',
        tutor_phone: row.tutor_phone || ''
      })),
      extraStudents: [],
      unjustifiedAbsences: absenteesResult.rows.map(row => ({
        studentName: `${row.first_name} ${row.last_name}`,
        student: {
          id: row.student_id,
          firstName: row.first_name,
          lastName: row.last_name
        },
        school: row.scuola || '',
        tutor_name: row.tutor_first_name ? `${row.tutor_first_name} ${row.tutor_last_name}` : 'N/D',
        tutor_phone: row.tutor_phone || '',
        mainTutor: row.tutor_first_name ? {
          firstName: row.tutor_first_name,
          lastName: row.tutor_last_name,
          phone: row.tutor_phone,
          email: row.tutor_email,
          fullName: `${row.tutor_first_name} ${row.tutor_last_name}`
        } : null
      }))
    };

    return sendSuccess(res, 200, responseData);

  } catch (error) {
    next(error);
  } finally {
    client.release();
  }
};

const getIsoWeekKey = (dateObj) => {
  const d = new Date(Date.UTC(dateObj.getFullYear(), dateObj.getMonth(), dateObj.getDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil((((d - yearStart) / 86400000) + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
};

const computeExpectedMeals = (students, fromDateStr, toDateStr) => {
  const [fy, fm, fd] = fromDateStr.split('-').map(Number);
  const [ty, tm, td] = toDateStr.split('-').map(Number);
  const start = new Date(fy, fm - 1, fd);
  const end = new Date(ty, tm - 1, td);

  const daysInRange = [];
  for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
    const dow = d.getDay() === 0 ? 7 : d.getDay();
    daysInRange.push({
      dow,
      weekKey: getIsoWeekKey(d)
    });
  }

  const expectedByStudent = new Map();
  let totalExpected = 0;

  for (const s of students) {
    const subDays = Array.isArray(s.giorni_abbonamento) ? s.giorni_abbonamento.map(Number) : [];
    const weeklyMeals = parseInt(s.pasti_settimanali ?? 0, 10) || 0;
    if (weeklyMeals <= 0 || subDays.length === 0) {
      expectedByStudent.set(s.id, 0);
      continue;
    }

    const weekSubCounts = new Map();
    for (const day of daysInRange) {
      if (subDays.includes(day.dow)) {
        weekSubCounts.set(day.weekKey, (weekSubCounts.get(day.weekKey) || 0) + 1);
      }
    }

    let studentExpected = 0;
    for (const subCount of weekSubCounts.values()) {
      studentExpected += Math.min(weeklyMeals, subCount);
    }

    expectedByStudent.set(s.id, studentExpected);
    totalExpected += studentExpected;
  }

  return { totalExpected, expectedByStudent };
};

/**
 * GET /api/reports/mensa?year=YYYY&month=MM (oppure ?from=YYYY-MM-DD&to=YYYY-MM-DD)
 * Statistiche mensa per anno/mese o range di date.
 */
exports.getMensaReport = async (req, res, next) => {
  const { year, month } = req.query;
  let { from, to } = req.query;
  let parsedYear = null;
  let parsedMonth = null;

  if (year !== undefined || month !== undefined) {
    if (!year || !month) {
      return sendError(res, 400, "Parametri 'year' e 'month' obbligatori.");
    }
    const y = parseInt(year, 10);
    const m = parseInt(month, 10);
    if (isNaN(y) || isNaN(m) || m < 1 || m > 12) {
      return sendError(res, 400, "Valori 'year' o 'month' non validi (month: 1-12).");
    }
    parsedYear = y;
    parsedMonth = m;
    from = `${y}-${String(m).padStart(2, '0')}-01`;
    const lastDay = new Date(y, m, 0).getDate();
    to = `${y}-${String(m).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
  } else if (!from || !to || !/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to)) {
    return sendError(res, 400, "Parametri 'year' e 'month' (o 'from' e 'to' nel formato YYYY-MM-DD) obbligatori.");
  } else {
    parsedYear = parseInt(from.slice(0, 4), 10);
    parsedMonth = parseInt(from.slice(5, 7), 10);
  }

  const client = await db.getPool().connect();
  try {
    // 1. Totale pasti mensa serviti nel periodo (presenti con status = 'PRESENT' e canteen_used = true)
    const totalMensaQuery = `
      SELECT COUNT(*) AS total_mensa
      FROM attendances
      WHERE date BETWEEN $1 AND $2
        AND status = 'PRESENT'
        AND canteen_used = true;
    `;

    // 2. Breakdown giornaliero (per grafico e dettaglio studenti serviti)
    const dailyBreakdownQuery = `
      SELECT 
        a.date,
        COUNT(CASE WHEN a.status = 'PRESENT' AND a.canteen_used = true THEN 1 END) AS regular_mensa,
        0 AS extra_mensa,
        COUNT(CASE WHEN a.status = 'PRESENT' AND a.canteen_used = true THEN 1 END) AS total_mensa,
        COALESCE(
          json_agg(
            json_build_object('id', s.id, 'name', s.nome || ' ' || s.cognome)
          ) FILTER (WHERE a.status = 'PRESENT' AND a.canteen_used = true),
          '[]'::json
        ) AS students
      FROM attendances a
      JOIN students s ON a.student_id = s.id
      WHERE a.date BETWEEN $1 AND $2
        AND a.status = 'PRESENT'
        AND a.canteen_used = true
      GROUP BY a.date
      ORDER BY a.date ASC;
    `;

    // 3. Elenco studenti e relativi pasti consegnati nel periodo per stima e breakdown
    const studentsMensaQuery = `
      SELECT 
        s.id,
        s.nome AS first_name,
        s.cognome AS last_name,
        s.scuola,
        s.giorni_abbonamento,
        s.pasti_settimanali,
        COUNT(CASE WHEN a.status = 'PRESENT' AND a.canteen_used = true THEN 1 END) AS delivered_regular,
        0 AS delivered_extra,
        COUNT(CASE WHEN a.status = 'PRESENT' AND a.canteen_used = true THEN 1 END) AS delivered_total
      FROM students s
      LEFT JOIN attendances a ON a.student_id = s.id AND a.date BETWEEN $1 AND $2
      GROUP BY s.id, s.nome, s.cognome, s.scuola, s.giorni_abbonamento, s.pasti_settimanali
      ORDER BY s.cognome ASC, s.nome ASC;
    `;

    const totalResult = await client.query(totalMensaQuery, [from, to]);
    const dailyResult = await client.query(dailyBreakdownQuery, [from, to]);
    const studentsResult = await client.query(studentsMensaQuery, [from, to]);

    const studentRows = studentsResult?.rows || [];
    const { totalExpected, expectedByStudent } = computeExpectedMeals(studentRows, from, to);

    const deliveredTotal = parseInt(totalResult?.rows?.[0]?.total_mensa || 0, 10);
    const deliveredRegular = deliveredTotal;
    const deliveredExtra = 0;

    return sendSuccess(res, 200, {
      year: parsedYear,
      month: parsedMonth,
      from,
      to,
      range: { from, to },
      totalMensa: deliveredTotal,
      deliveredTotal,
      deliveredRegular,
      deliveredExtra,
      expectedMensa: totalExpected,
      expectedMeals: totalExpected,
      extraMensa: deliveredExtra,
      dailyBreakdown: (dailyResult?.rows || []).map(r => ({
        date: formatDateStr(r.date),
        regularMensa: parseInt(r.regular_mensa, 10),
        extraMensa: parseInt(r.extra_mensa, 10),
        totalMensa: parseInt(r.total_mensa, 10),
        students: Array.isArray(r.students) ? r.students : []
      })),
      studentsBreakdown: studentRows.map(s => ({
        student_id: s.id,
        first_name: s.first_name,
        last_name: s.last_name,
        studentName: `${s.first_name} ${s.last_name}`,
        school: s.scuola || '',
        pasti_settimanali: parseInt(s.pasti_settimanali ?? 0, 10),
        expectedMeals: expectedByStudent.get(s.id) || 0,
        deliveredRegular: parseInt(s.delivered_regular || 0, 10),
        deliveredExtra: parseInt(s.delivered_extra || 0, 10),
        deliveredTotal: parseInt(s.delivered_total || 0, 10)
      }))
    });

  } catch (error) {
    next(error);
  } finally {
    client.release();
  }
};

/**
 * GET /api/reports/monthly?year=YYYY&month=MM
 * Andamento mensile presenze e statistiche per anno e mese.
 */
exports.getMonthlyReport = async (req, res, next) => {
  const { year, month } = req.query;

  if (!year || !month) {
    return sendError(res, 400, "Parametri 'year' e 'month' obbligatori.");
  }

  const y = parseInt(year, 10);
  const m = parseInt(month, 10);

  if (isNaN(y) || isNaN(m) || m < 1 || m > 12) {
    return sendError(res, 400, "Valori 'year' o 'month' non validi (month: 1-12).");
  }

  const fromDate = `${y}-${String(m).padStart(2, '0')}-01`;
  const lastDay = new Date(y, m, 0).getDate();
  const toDate = `${y}-${String(m).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;

  const client = await db.getPool().connect();

  try {
    // 1. Statistiche complessive mese
    const totalsQuery = `
      SELECT 
        COUNT(CASE WHEN status = 'PRESENT' THEN 1 END) AS total_present,
        0 AS total_extra_present,
        COUNT(CASE WHEN status = 'ABSENT' THEN 1 END) AS total_unjustified_absent,
        0 AS total_excused,
        COUNT(CASE WHEN status = 'PRESENT' AND canteen_used = true THEN 1 END) AS total_meals,
        COUNT(DISTINCT date) AS active_days
      FROM attendances
      WHERE date BETWEEN $1 AND $2;
    `;

    // 2. Andamento giorno per giorno del mese
    const dailyTrendQuery = `
      SELECT 
        date,
        COUNT(CASE WHEN status = 'PRESENT' THEN 1 END) AS present,
        0 AS extra,
        COUNT(CASE WHEN status = 'ABSENT' THEN 1 END) AS absent,
        0 AS excused,
        COUNT(CASE WHEN status = 'PRESENT' AND canteen_used = true THEN 1 END) AS meals
      FROM attendances
      WHERE date BETWEEN $1 AND $2
      GROUP BY date
      ORDER BY date ASC;
    `;

    // 3. Frequenza e presenze per studente nel mese con giorni coperti da pacchetti assegnati (D2)
    const studentBreakdownQuery = `
      SELECT 
        s.id AS student_id,
        s.nome AS first_name,
        s.cognome AS last_name,
        s.scuola,
        COUNT(CASE WHEN a.status = 'PRESENT' THEN 1 END) AS days_present,
        0 AS extra_days,
        COUNT(CASE WHEN a.status = 'ABSENT' AND a.id IS NOT NULL THEN 1 END) AS days_absent,
        0 AS days_excused,
        COUNT(CASE WHEN a.status = 'PRESENT' AND a.canteen_used = true THEN 1 END) AS meals_count,
        COALESCE(smt.covered_days, 0) AS covered_days
      FROM students s
      LEFT JOIN attendances a ON a.student_id = s.id AND a.date BETWEEN $1 AND $2
      LEFT JOIN (
        SELECT student_id, COALESCE(SUM(covered_days), 0) AS covered_days
        FROM student_monthly_tariffs
        WHERE year = $3 AND month = $4
        GROUP BY student_id
      ) smt ON smt.student_id = s.id
      GROUP BY s.id, s.nome, s.cognome, s.scuola, smt.covered_days
      ORDER BY s.cognome ASC, s.nome ASC;
    `;

    const totalsRes = await client.query(totalsQuery, [fromDate, toDate]);
    const dailyTrendRes = await client.query(dailyTrendQuery, [fromDate, toDate]);
    const studentRes = await client.query(studentBreakdownQuery, [fromDate, toDate, y, m]);

    const tot = totalsRes.rows[0] || {};

    return sendSuccess(res, 200, {
      year: y,
      month: m,
      from: fromDate,
      to: toDate,
      summary: {
        totalPresent: parseInt(tot.total_present || 0, 10),
        totalExtraPresent: 0,
        totalUnjustifiedAbsent: parseInt(tot.total_unjustified_absent || 0, 10),
        totalExcused: 0,
        totalMeals: parseInt(tot.total_meals || 0, 10),
        activeDays: parseInt(tot.active_days || 0, 10)
      },
      dailyTrend: dailyTrendRes.rows.map(r => ({
        date: formatDateStr(r.date),
        present: parseInt(r.present, 10),
        extra: 0,
        absent: parseInt(r.absent, 10),
        excused: 0,
        meals: parseInt(r.meals, 10)
      })),
      studentsSummary: studentRes.rows.map(r => {
        const daysPresent = parseInt(r.days_present || 0, 10);
        const daysAbsent = parseInt(r.days_absent || 0, 10);
        const presenzePagate = parseInt(r.covered_days ?? r.presenze_pagate ?? 0, 10);
        const eccedenza = Math.max(0, daysPresent - presenzePagate);

        return {
          student_id: r.student_id,
          first_name: r.first_name,
          last_name: r.last_name,
          studentName: `${r.first_name} ${r.last_name}`,
          school: r.scuola || '',
          days_present: daysPresent,
          extra_days: 0,
          days_absent: daysAbsent,
          days_excused: 0,
          meals_count: parseInt(r.meals_count || 0, 10),
          presenze_pagate: presenzePagate,
          covered_days: presenzePagate,
          eccedenza: eccedenza
        };
      })
    });

  } catch (error) {
    next(error);
  } finally {
    client.release();
  }
};

/**
 * Salva/aggiorna le presenze pagate mensili per gli studenti
 * Accessibile ad ADMIN e OFFICE
 */
exports.saveMonthlyPlans = async (req, res, next) => {
  const { year, month, plans } = req.body;

  if (!year || !month || !Array.isArray(plans)) {
    return sendError(res, 400, "Parametri 'year', 'month' e array 'plans' obbligatori.");
  }

  const y = parseInt(year, 10);
  const m = parseInt(month, 10);
  if (isNaN(y) || isNaN(m) || m < 1 || m > 12) {
    return sendError(res, 400, "Valori 'year' o 'month' non validi.");
  }

  const client = await db.getPool().connect();
  try {
    await client.query('BEGIN');
    const upsertQuery = `
      INSERT INTO student_monthly_plans (student_id, year, month, presenze_pagate)
      VALUES ($1, $2, $3, $4)
      ON CONFLICT (student_id, year, month)
      DO UPDATE SET 
        presenze_pagate = EXCLUDED.presenze_pagate,
        updated_at = NOW()
      RETURNING id, student_id, year, month, presenze_pagate;
    `;

    const results = [];
    for (const item of plans) {
      if (!item.student_id) continue;
      const count = Math.max(0, parseInt(item.presenze_pagate ?? 0, 10) || 0);
      const r = await client.query(upsertQuery, [item.student_id, y, m, count]);
      results.push(r.rows[0]);
    }

    await client.query('COMMIT');
    return sendSuccess(res, 200, {
      message: `${results.length} piani mensili aggiornati con successo.`,
      updated: results
    });
  } catch (error) {
    await client.query('ROLLBACK');
    next(error);
  } finally {
    client.release();
  }
};

/**
 * Report Commesse e Ore Docenti
 * Accessibile ad ADMIN e OFFICE
 */
exports.getProjectsReport = async (req, res, next) => {
  try {
    const projectRepository = require('../repositories/projectRepository');
    const rows = await projectRepository.getProjectsReportData();

    // Raggruppamento per commessa
    const projectsMap = {};
    let grandTotalHours = 0;
    let grandTotalCost = 0;

    for (const row of rows) {
      if (!projectsMap[row.project_id]) {
        projectsMap[row.project_id] = {
          id: row.project_id,
          title: row.title,
          location: row.location,
          total_hours: 0,
          total_cost: 0,
          teachers: []
        };
      }

      if (row.user_id) {
        const hours = row.assigned_hours ? Number(row.assigned_hours) : 0;
        const rate = row.hourly_rate ? Number(row.hourly_rate) : 0;
        const cost = hours * rate;

        projectsMap[row.project_id].total_hours += hours;
        projectsMap[row.project_id].total_cost += cost;
        grandTotalHours += hours;
        grandTotalCost += cost;

        projectsMap[row.project_id].teachers.push({
          user_id: row.user_id,
          first_name: row.first_name,
          last_name: row.last_name,
          email: row.email,
          hourly_rate: rate,
          assigned_hours: hours,
          total_cost: cost
        });
      }
    }

    const projectsList = Object.values(projectsMap);

    return sendSuccess(res, 200, {
      summary: {
        total_projects: projectsList.length,
        total_hours: Number(grandTotalHours.toFixed(2)),
        total_cost: Number(grandTotalCost.toFixed(2))
      },
      projects: projectsList
    });
  } catch (error) {
    next(error);
  }
};

const calculateShiftHours = (startTime, endTime) => {
  if (!startTime || !endTime) return 0;
  const [sh, sm] = String(startTime).slice(0, 5).split(':').map(Number);
  const [eh, em] = String(endTime).slice(0, 5).split(':').map(Number);
  const diffMinutes = (eh * 60 + (em || 0)) - (sh * 60 + (sm || 0));
  return Math.max(0, diffMinutes / 60);
};

const computeCoursesBalance = async (client, { status = 'ALL' } = {}) => {
  const todayStr = new Date().toISOString().slice(0, 10);
  const [projectsRes, enrollRes, instRes, expRes, tpRes, ptRes] = await Promise.all([
    client.query(
      `SELECT id, title, type, enrollment_fee, max_enrolled, actual_enrolled,
              start_date, end_date, is_manually_closed, closed_at
       FROM projects
       WHERE type != 'DOPOSCUOLA'
       ORDER BY title ASC`
    ),
    client.query(
      `SELECT project_id, COALESCE(SUM(total_amount), 0)::numeric AS expected_revenues
       FROM course_enrollments
       GROUP BY project_id`
    ),
    client.query(
      `SELECT ce.project_id,
              COALESCE(SUM(CASE WHEN ci.status = 'PAID' THEN ci.amount ELSE 0 END), 0)::numeric AS paid_revenues,
              COALESCE(SUM(CASE WHEN ci.status = 'PENDING' THEN ci.amount ELSE 0 END), 0)::numeric AS pending_revenues
       FROM course_installments ci
       JOIN course_enrollments ce ON ce.id = ci.enrollment_id
       GROUP BY ce.project_id`
    ),
    client.query(
      `SELECT project_id, COALESCE(SUM(amount), 0)::numeric AS expenses_total
       FROM course_expenses
       GROUP BY project_id`
    ),
    client.query(
      `SELECT project_id, COALESCE(SUM(amount), 0)::numeric AS teacher_payments_total
       FROM course_teacher_payments
       GROUP BY project_id`
    ),
    client.query(
      `SELECT project_id, COALESCE(SUM(COALESCE(hourly_rate, 0) * COALESCE(assigned_hours, 0)), 0)::numeric AS agreed_teacher_cost
       FROM project_teachers
       GROUP BY project_id`
    )
  ]);

  const expectedMap = new Map(enrollRes.rows.map(r => [r.project_id, Number(r.expected_revenues || 0)]));
  const paidMap = new Map(instRes.rows.map(r => [r.project_id, Number(r.paid_revenues || 0)]));
  const pendingMap = new Map(instRes.rows.map(r => [r.project_id, Number(r.pending_revenues || 0)]));
  const expMap = new Map(expRes.rows.map(r => [r.project_id, Number(r.expenses_total || 0)]));
  const tpMap = new Map(tpRes.rows.map(r => [r.project_id, Number(r.teacher_payments_total || 0)]));
  const agreedMap = new Map(ptRes.rows.map(r => [r.project_id, Number(r.agreed_teacher_cost || 0)]));

  const normalizedStatus = String(status || 'ALL').trim().toUpperCase();

  const items = projectsRes.rows.map((p) => {
    const startDate = formatDateStr(p.start_date);
    const endDate = formatDateStr(p.end_date);
    const closedAt = formatDateStr(p.closed_at);
    const isManuallyClosed = Boolean(p.is_manually_closed);
    const isConcluded = isManuallyClosed || (Boolean(endDate) && endDate < todayStr);
    const effectiveEndDate = isManuallyClosed ? (closedAt || endDate) : endDate;

    const expectedRevenues = Number((expectedMap.get(p.id) || 0).toFixed(2));
    const paidRevenues = Number((paidMap.get(p.id) || 0).toFixed(2));
    const pendingRevenues = Number((pendingMap.get(p.id) || 0).toFixed(2));
    const expensesTotal = Number((expMap.get(p.id) || 0).toFixed(2));
    const teacherPaymentsTotal = Number((tpMap.get(p.id) || 0).toFixed(2));
    const totalExpenses = Number((expensesTotal + teacherPaymentsTotal).toFixed(2));
    const agreedTeacherCost = Number((agreedMap.get(p.id) || 0).toFixed(2));
    const finalBalance = Number((paidRevenues - totalExpenses).toFixed(2));

    return {
      id: p.id,
      project_id: p.id,
      title: p.title,
      type: p.type,
      start_date: startDate,
      end_date: endDate,
      is_manually_closed: isManuallyClosed,
      closed_at: closedAt,
      is_concluded: isConcluded,
      effective_end_date: effectiveEndDate,
      expected_revenues: expectedRevenues,
      paid_revenues: paidRevenues,
      pending_revenues: pendingRevenues,
      expenses_total: expensesTotal,
      teacher_payments_total: teacherPaymentsTotal,
      total_expenses: totalExpenses,
      agreed_teacher_cost: agreedTeacherCost,
      final_balance: finalBalance
    };
  });

  if (normalizedStatus === 'ACTIVE') {
    return items.filter(c => !c.is_concluded);
  }
  if (normalizedStatus === 'CONCLUDED') {
    return items.filter(c => c.is_concluded);
  }
  return items;
};

/**
 * Report Bilancio Corsi (Solo ADMIN)
 * GET /api/reports/courses-balance?status=ALL|ACTIVE|CONCLUDED
 */
exports.getCoursesBalanceReport = async (req, res, next) => {
  const rawStatus = req.query.status || 'ALL';
  const normalizedStatus = String(rawStatus).trim().toUpperCase();
  if (!['ALL', 'ACTIVE', 'CONCLUDED'].includes(normalizedStatus)) {
    return sendError(res, 400, "Parametro 'status' non valido (consentiti: ALL, ACTIVE, CONCLUDED).");
  }

  const client = await db.getPool().connect();
  try {
    const courses = await computeCoursesBalance(client, { status: normalizedStatus });
    const summary = {
      total_courses: courses.length,
      total_paid_revenues: Number(courses.reduce((acc, c) => acc + c.paid_revenues, 0).toFixed(2)),
      total_pending_revenues: Number(courses.reduce((acc, c) => acc + c.pending_revenues, 0).toFixed(2)),
      total_expenses: Number(courses.reduce((acc, c) => acc + c.total_expenses, 0).toFixed(2)),
      total_final_balance: Number(courses.reduce((acc, c) => acc + c.final_balance, 0).toFixed(2))
    };

    return sendSuccess(res, 200, {
      status: normalizedStatus,
      summary,
      courses
    });
  } catch (error) {
    next(error);
  } finally {
    client.release();
  }
};

/**
 * Report Finanziario Mensile (Solo ADMIN)
 * Calcolo entrate/uscite previste ed effettive per Doposcuola e Corsi,
 * totale pasti emessi e uscite docenti.
 * GET /api/reports/financial-monthly?year=YYYY&month=MM
 */
exports.getFinancialMonthlyReport = async (req, res, next) => {
  const { year, month } = req.query;
  if (!year || !month) {
    return sendError(res, 400, "Parametri 'year' e 'month' obbligatori.");
  }

  const y = parseInt(year, 10);
  const m = parseInt(month, 10);
  if (isNaN(y) || isNaN(m) || m < 1 || m > 12) {
    return sendError(res, 400, "Valori 'year' o 'month' non validi.");
  }

  const fromDate = `${y}-${String(m).padStart(2, '0')}-01`;
  const lastDay = new Date(y, m, 0).getDate();
  const toDate = `${y}-${String(m).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
  const todayStr = new Date().toISOString().slice(0, 10);

  const client = await db.getPool().connect();
  try {
    const mealTariffRepository = require('../repositories/mealTariffRepository');
    const mealTariffsRes = await client.query(
      `SELECT id, price, valid_from, valid_to FROM meal_tariffs ORDER BY valid_from DESC, valid_to DESC`
    );
    const mealTariffs = mealTariffsRes.rows;
    const mealFee = mealTariffRepository.resolveTariffForDate(mealTariffs, toDate, 5.50);

    // 1. Chiusure straordinarie del mese
    const closuresRes = await client.query(
      `SELECT date FROM closure_days WHERE date BETWEEN $1 AND $2`,
      [fromDate, toDate]
    );
    const closureDates = new Set(closuresRes.rows.map(r => formatDateStr(r.date)));

    // 2. Studenti e pacchetti assegnati nel mese per calcolo presenze attese (D11)
    const studentsRes = await client.query(
      `SELECT id, nome AS first_name, cognome AS last_name, scuola, giorni_abbonamento, pasti_settimanali 
       FROM students 
       ORDER BY cognome ASC, nome ASC`
    );
    const students = studentsRes.rows;

    // 3. Caricamento tariffe attive dei pacchetti doposcuola (1_DAY_WEEK..5_DAYS_WEEK + ONE_OFF)
    const activePackagesRes = await client.query(
      `SELECT p.code, p.days_per_week, t.price, t.valid_from
       FROM afterschool_packages p
       JOIN afterschool_tariffs t ON p.id = t.package_id
       WHERE (p.is_active = true OR p.code = 'ONE_OFF')
         AND t.valid_from <= $1 AND t.valid_to >= $1
       ORDER BY t.valid_from DESC`,
      [fromDate]
    );
    const packagePriceByCode = new Map();
    const packagePriceByDaysPerWeek = new Map();
    for (const row of activePackagesRes.rows) {
      if (row.code && !packagePriceByCode.has(row.code)) {
        packagePriceByCode.set(row.code, Number(row.price));
      }
      if (row.days_per_week !== null && row.days_per_week !== undefined && !packagePriceByDaysPerWeek.has(Number(row.days_per_week))) {
        packagePriceByDaysPerWeek.set(Number(row.days_per_week), Number(row.price));
      }
    }
    const oneOffFee = packagePriceByCode.has('ONE_OFF') ? packagePriceByCode.get('ONE_OFF') : 15.00;

    // Pacchetti assegnati agli studenti nel mese
    const assignedTariffsRes = await client.query(
      `SELECT id, student_id, amount_paid, covered_days, is_paid
       FROM student_monthly_tariffs
       WHERE year = $1 AND month = $2`,
      [y, m]
    );

    const assignedRevenueByStudent = new Map();
    const assignedCoverageByStudent = new Map();
    const unpaidPackagesByStudent = new Map();
    const studentsWithAssignedPackage = new Set();

    for (const row of assignedTariffsRes.rows) {
      studentsWithAssignedPackage.add(row.student_id);
      const amt = Number(row.amount_paid || 0);
      assignedRevenueByStudent.set(
        row.student_id,
        (assignedRevenueByStudent.get(row.student_id) || 0) + amt
      );
      assignedCoverageByStudent.set(
        row.student_id,
        (assignedCoverageByStudent.get(row.student_id) || 0) + Number(row.covered_days || 0)
      );
      if (!row.is_paid) {
        unpaidPackagesByStudent.set(
          row.student_id,
          (unpaidPackagesByStudent.get(row.student_id) || 0) + amt
        );
      }
    }

    const expectedDaysByStudent = new Map();
    let totalExpectedStudentDays = 0;

    for (const s of students) {
      const sDays = assignedCoverageByStudent.get(s.id) || 0;
      expectedDaysByStudent.set(s.id, sDays);
      totalExpectedStudentDays += sDays;
    }

    // Allocazioni pagamenti per competenza (ref_year = y, ref_month = m) per calcolo pending EXTRA / MEALS
    const periodAllocationsRes = await client.query(
      `SELECT p.student_id, a.allocation_type, COALESCE(SUM(a.amount), 0) AS allocated_amount
       FROM afterschool_payment_allocations a
       JOIN afterschool_payments p ON p.id = a.payment_id
       WHERE a.ref_year = $1 AND a.ref_month = $2
         AND a.allocation_type IN ('EXTRA', 'MEALS')
       GROUP BY p.student_id, a.allocation_type`,
      [y, m]
    );
    const allocatedExtraByStudent = new Map();
    const allocatedMealsByStudent = new Map();
    for (const row of periodAllocationsRes.rows) {
      if (row.allocation_type === 'EXTRA') {
        allocatedExtraByStudent.set(row.student_id, Number(row.allocated_amount || 0));
      } else if (row.allocation_type === 'MEALS') {
        allocatedMealsByStudent.set(row.student_id, Number(row.allocated_amount || 0));
      }
    }

    // Incassi effettivi per CASSA nel mese (payment_date BETWEEN fromDate AND toDate)
    const cashCollectedRes = await client.query(
      `SELECT COALESCE(SUM(total_amount), 0)::numeric AS total_collected
       FROM afterschool_payments
       WHERE payment_date BETWEEN $1 AND $2`,
      [fromDate, toDate]
    );
    const cashCollectedTotal = Number(Number(cashCollectedRes.rows[0]?.total_collected || 0).toFixed(2));

    // Presenze registrate e pasti effettivi (solo status = 'PRESENT')
    const attendancesRes = await client.query(
      `SELECT student_id, date, status, canteen_used 
       FROM attendances 
       WHERE date BETWEEN $1 AND $2`,
      [fromDate, toDate]
    );
    const attendances = attendancesRes.rows;
    const totalActualStudentDays = attendances.filter(a => a.status === 'PRESENT').length;
    const actualMealsCount = attendances.filter(a => a.status === 'PRESENT' && a.canteen_used).length;

    const studentPresenceMap = new Map();
    const studentMealsRevMap = new Map();
    for (const a of attendances) {
      if (a.status === 'PRESENT') {
        studentPresenceMap.set(a.student_id, (studentPresenceMap.get(a.student_id) || 0) + 1);
        if (a.canteen_used) {
          const unitMealPrice = mealTariffRepository.resolveTariffForDate(mealTariffs, a.date, mealFee);
          studentMealsRevMap.set(
            a.student_id,
            Number(((studentMealsRevMap.get(a.student_id) || 0) + unitMealPrice).toFixed(2))
          );
        }
      }
    }

    // Calcolo entrate doposcuola per studente: Previsto/Maturato vs Pending (Actual è strictly cash-basis)
    let expectedPackagesRevenue = 0;
    let pendingPackagesRevenue = 0;
    let totalExtraRevenue = 0;
    let pendingExtraRevenue = 0;
    let totalMealsRevenue = 0;
    let pendingMealsRevenue = 0;

    for (const s of students) {
      const hasAssigned = studentsWithAssignedPackage.has(s.id);
      const studentExpectedPkg = hasAssigned ? (assignedRevenueByStudent.get(s.id) || 0) : 0;
      const cov = hasAssigned ? (assignedCoverageByStudent.get(s.id) || 0) : 0;

      expectedPackagesRevenue += studentExpectedPkg;
      pendingPackagesRevenue += unpaidPackagesByStudent.get(s.id) || 0;

      const pres = studentPresenceMap.get(s.id) || 0;
      const extraDays = Math.max(0, pres - cov);
      const extraRev = extraDays * oneOffFee;
      totalExtraRevenue += extraRev;
      const extraPaid = allocatedExtraByStudent.get(s.id) || 0;
      pendingExtraRevenue += Math.max(0, extraRev - extraPaid);

      const mealsRev = studentMealsRevMap.get(s.id) || 0;
      totalMealsRevenue += mealsRev;
      const mealsPaid = allocatedMealsByStudent.get(s.id) || 0;
      pendingMealsRevenue += Math.max(0, mealsRev - mealsPaid);
    }

    const doposcuolaExpectedRevenues = Number((expectedPackagesRevenue + totalExtraRevenue + totalMealsRevenue).toFixed(2));
    const doposcuolaActualRevenues = cashCollectedTotal;
    const doposcuolaPendingRevenues = Number((pendingPackagesRevenue + pendingExtraRevenue + pendingMealsRevenue).toFixed(2));

    // 4. Turni docenti doposcuola nel mese
    const shiftsRes = await client.query(
      `SELECT ts.id, ts.user_id, ts.shift_date, ts.start_time, ts.end_time,
              COALESCE(u.first_name, u.nome) AS first_name,
              COALESCE(u.last_name, u.cognome) AS last_name,
              COALESCE(aa.hourly_rate, 0)::numeric AS hourly_rate
       FROM teacher_shifts ts
       JOIN users u ON ts.user_id = u.id
       LEFT JOIN afterschool_assignments aa ON ts.user_id = aa.user_id
       WHERE ts.shift_date BETWEEN $1 AND $2
       ORDER BY ts.shift_date ASC, ts.start_time ASC`,
      [fromDate, toDate]
    );

    const afterschoolTeachersMap = {};
    let afterschoolExpectedTeacherCost = 0;
    let afterschoolActualTeacherCost = 0;
    let afterschoolTotalHours = 0;

    for (const shift of shiftsRes.rows) {
      const hours = calculateShiftHours(shift.start_time, shift.end_time);
      const rate = Number(shift.hourly_rate || 0);
      const cost = hours * rate;

      afterschoolExpectedTeacherCost += cost;
      afterschoolTotalHours += hours;

      const shiftDateStr = formatDateStr(shift.shift_date);
      if (shiftDateStr <= todayStr) {
        afterschoolActualTeacherCost += cost;
      }

      if (!afterschoolTeachersMap[shift.user_id]) {
        afterschoolTeachersMap[shift.user_id] = {
          user_id: shift.user_id,
          name: `${shift.first_name} ${shift.last_name}`.trim(),
          hourly_rate: rate,
          shifts_count: 0,
          total_hours: 0,
          total_cost: 0
        };
      }
      afterschoolTeachersMap[shift.user_id].shifts_count++;
      afterschoolTeachersMap[shift.user_id].total_hours += hours;
      afterschoolTeachersMap[shift.user_id].total_cost += cost;
    }

    // Se il mese selezionato è passato, tutti i turni programmati sono consuntivati
    if (toDate < todayStr) {
      afterschoolActualTeacherCost = afterschoolExpectedTeacherCost;
    }

    // 4b. Note spese doposcuola caricate nel mese (Mensa e Altro)
    const expensesRes = await client.query(
      `SELECT category, COALESCE(SUM(amount), 0) AS total_amount
       FROM afterschool_expenses
       WHERE expense_date BETWEEN $1 AND $2
       GROUP BY category`,
      [fromDate, toDate]
    );

    let actualMensaExpenses = 0;
    let actualOtherExpenses = 0;
    for (const row of expensesRes.rows) {
      if (row.category === 'MENSA') {
        actualMensaExpenses += Number(row.total_amount || 0);
      } else if (row.category === 'ALTRO') {
        actualOtherExpenses += Number(row.total_amount || 0);
      }
    }
    actualMensaExpenses = Number(actualMensaExpenses.toFixed(2));
    actualOtherExpenses = Number(actualOtherExpenses.toFixed(2));

    // Eliminata la tariffa fissa fornitore mensa: il costo mensa corrisponde al totale delle spese MENSA inserite
    const expectedMealCost = actualMensaExpenses;
    const actualMealCost = actualMensaExpenses;

    const doposcuolaExpectedExpenses = Number((afterschoolExpectedTeacherCost + expectedMealCost + actualOtherExpenses).toFixed(2));
    const doposcuolaActualExpenses = Number((afterschoolActualTeacherCost + actualMealCost + actualOtherExpenses).toFixed(2));

    // 5. Corsi (Projects != 'DOPOSCUOLA')
    const coursesRes = await client.query(
      `SELECT p.id, p.title, p.type, p.enrollment_fee, p.max_enrolled,
              p.start_date, p.end_date
       FROM projects p
       WHERE p.type != 'DOPOSCUOLA'
       ORDER BY p.title ASC`
    );

    const projectTeachersRes = await client.query(
      `SELECT pt.project_id, pt.user_id, pt.hourly_rate, pt.assigned_hours,
              COALESCE(u.first_name, u.nome) AS first_name,
              COALESCE(u.last_name, u.cognome) AS last_name,
              p.title AS project_title, p.end_date
       FROM project_teachers pt
       JOIN users u ON pt.user_id = u.id
       JOIN projects p ON pt.project_id = p.id
       WHERE p.type != 'DOPOSCUOLA'
       ORDER BY p.title ASC, COALESCE(u.last_name, u.cognome) ASC`
    );

    const coursesPaidRes = await client.query(
      `SELECT COALESCE(SUM(ci.amount), 0)::numeric AS actual_revenues
       FROM course_installments ci
       JOIN course_enrollments ce ON ce.id = ci.enrollment_id
       JOIN projects p ON p.id = ce.project_id
       WHERE p.type != 'DOPOSCUOLA'
         AND ci.status = 'PAID'
         AND ci.paid_at >= $1 AND ci.paid_at <= $2`,
      [fromDate, toDate]
    );

    const coursesRemainingRes = await client.query(
      `SELECT COALESCE(SUM(ci.amount), 0)::numeric AS remaining_revenues
       FROM course_installments ci
       JOIN course_enrollments ce ON ce.id = ci.enrollment_id
       JOIN projects p ON p.id = ce.project_id
       WHERE p.type != 'DOPOSCUOLA'
         AND ci.status = 'PENDING'`
    );

    const coursesActualRevenues = Number(Number(coursesPaidRes.rows[0]?.actual_revenues || 0).toFixed(2));
    const coursesRemainingRevenues = Number(Number(coursesRemainingRes.rows[0]?.remaining_revenues || 0).toFixed(2));

    let coursesExpectedExpenses = 0;
    let coursesActualExpenses = 0;

    const coursesTeachersBreakdown = [];

    for (const c of coursesRes.rows) {
      const sDate = c.start_date ? formatDateStr(c.start_date) : null;
      const eDate = c.end_date ? formatDateStr(c.end_date) : null;

      const isActiveInMonth = (!sDate || sDate <= toDate) && (!eDate || eDate >= fromDate);
      const isFinishedInMonth = eDate && eDate >= fromDate && eDate <= toDate;

      // Docenti associati a questo corso
      const teachers = projectTeachersRes.rows.filter(pt => pt.project_id === c.id);
      for (const t of teachers) {
        const hours = Number(t.assigned_hours || 0);
        const rate = Number(t.hourly_rate || 0);
        const cost = hours * rate;

        if (isActiveInMonth) {
          coursesExpectedExpenses += cost;
        }
        if (isFinishedInMonth) {
          coursesActualExpenses += cost;
        }

        if (isActiveInMonth || isFinishedInMonth) {
          coursesTeachersBreakdown.push({
            project_id: c.id,
            project_title: c.title,
            user_id: t.user_id,
            teacher_name: `${t.first_name} ${t.last_name}`.trim(),
            hourly_rate: rate,
            assigned_hours: hours,
            total_cost: cost,
            is_finished: !!isFinishedInMonth
          });
        }
      }
    }

    const coursesBalance = await computeCoursesBalance(client, { status: 'ALL' });

    // Risposta aggregata
    return sendSuccess(res, 200, {
      year: y,
      month: m,
      from: fromDate,
      to: toDate,
      rates: {
        one_off_fee: oneOffFee,
        doposcuola_daily_fee: oneOffFee,
        meal_fee_student: mealFee
      },
      doposcuola: {
        revenues: {
          expected: doposcuolaExpectedRevenues,
          actual: doposcuolaActualRevenues,
          pending: doposcuolaPendingRevenues,
          expected_days: totalExpectedStudentDays,
          actual_days: totalActualStudentDays,
          expected_meals: actualMealsCount,
          actual_meals: actualMealsCount
        },
        expenses: {
          expected: doposcuolaExpectedExpenses,
          actual: doposcuolaActualExpenses,
          expected_teacher_cost: Number(afterschoolExpectedTeacherCost.toFixed(2)),
          actual_teacher_cost: Number(afterschoolActualTeacherCost.toFixed(2)),
          expected_catering_cost: expectedMealCost,
          actual_catering_cost: actualMealCost,
          expected_other_expenses: actualOtherExpenses,
          actual_other_expenses: actualOtherExpenses
        },
        margin: {
          expected: Number((doposcuolaExpectedRevenues - doposcuolaExpectedExpenses).toFixed(2)),
          actual: Number((doposcuolaActualRevenues - doposcuolaActualExpenses).toFixed(2))
        },
        total_meals: actualMealsCount,
        teachers: Object.values(afterschoolTeachersMap).map(t => ({
          ...t,
          total_hours: Number(t.total_hours.toFixed(2)),
          total_cost: Number(t.total_cost.toFixed(2))
        }))
      },
      courses: {
        revenues: {
          expected: null,
          actual: coursesActualRevenues,
          remaining: coursesRemainingRevenues
        },
        expenses: {
          expected: Number(coursesExpectedExpenses.toFixed(2)),
          actual: Number(coursesActualExpenses.toFixed(2))
        },
        margin: {
          expected: null,
          actual: Number((coursesActualRevenues - coursesActualExpenses).toFixed(2))
        },
        teachers: coursesTeachersBreakdown
      },
      courses_balance: coursesBalance,
      summary: {
        total_expected_revenues: Number(doposcuolaExpectedRevenues.toFixed(2)),
        total_actual_revenues: Number(doposcuolaActualRevenues.toFixed(2)),
        total_pending_revenues: Number(doposcuolaPendingRevenues.toFixed(2)),
        total_expected_expenses: Number(doposcuolaExpectedExpenses.toFixed(2)),
        total_actual_expenses: Number(doposcuolaActualExpenses.toFixed(2)),
        total_expected_margin: Number((doposcuolaExpectedRevenues - doposcuolaExpectedExpenses).toFixed(2)),
        total_actual_margin: Number((doposcuolaActualRevenues - doposcuolaActualExpenses).toFixed(2)),
        total_meals_issued: actualMealsCount
      }
    });

  } catch (error) {
    next(error);
  } finally {
    client.release();
  }
};

/**
 * Report Operativo Mensile (ADMIN e OFFICE)
 * Dettaglio per mese selezionato:
 * 1. Pasti consumati per alunno
 * 2. Costo per teacher doposcuola
 * 3. Costo per teacher corsi terminati nel mese
 * 4. Note spese doposcuola (Mensa / Altro)
 * GET /api/reports/operational-monthly?year=YYYY&month=MM
 */
exports.getOperationalMonthlyReport = async (req, res, next) => {
  const { year, month } = req.query;
  if (!year || !month) {
    return sendError(res, 400, "Parametri 'year' e 'month' obbligatori.");
  }

  const y = parseInt(year, 10);
  const m = parseInt(month, 10);
  if (isNaN(y) || isNaN(m) || m < 1 || m > 12) {
    return sendError(res, 400, "Valori 'year' o 'month' non validi.");
  }

  const fromDate = `${y}-${String(m).padStart(2, '0')}-01`;
  const lastDay = new Date(y, m, 0).getDate();
  const toDate = `${y}-${String(m).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;

  const client = await db.getPool().connect();
  try {
    // 1. Dettaglio Pasti per Alunno (solo status = 'PRESENT')
    const studentsRes = await client.query(
      `SELECT s.id, s.nome AS first_name, s.cognome AS last_name, s.scuola,
              s.giorni_abbonamento, s.pasti_settimanali,
              COUNT(CASE WHEN a.status = 'PRESENT' THEN 1 END) AS days_present,
              COUNT(CASE WHEN a.status = 'PRESENT' AND a.canteen_used = true THEN 1 END) AS meals_consumed
       FROM students s
       LEFT JOIN attendances a ON s.id = a.student_id AND a.date BETWEEN $1 AND $2
       GROUP BY s.id, s.nome, s.cognome, s.scuola, s.giorni_abbonamento, s.pasti_settimanali
       ORDER BY s.cognome ASC, s.nome ASC`,
      [fromDate, toDate]
    );

    const { expectedByStudent } = computeExpectedMeals(studentsRes.rows, fromDate, toDate);

    const studentsMeals = studentsRes.rows.map(s => ({
      student_id: s.id,
      first_name: s.first_name,
      last_name: s.last_name,
      student_name: `${s.first_name} ${s.last_name}`.trim(),
      school: s.scuola || '',
      days_present: parseInt(s.days_present || 0, 10),
      meals_consumed: parseInt(s.meals_consumed || 0, 10),
      expected_meals: expectedByStudent.get(s.id) || 0,
      weekly_meals: parseInt(s.pasti_settimanali ?? 0, 10)
    }));

    // 2. Costo Docenti Doposcuola nel Mese Selezionato
    const shiftsRes = await client.query(
      `SELECT ts.id, ts.user_id, ts.shift_date, ts.start_time, ts.end_time, ts.notes,
              COALESCE(u.first_name, u.nome) AS first_name,
              COALESCE(u.last_name, u.cognome) AS last_name,
              u.email, u.phone,
              COALESCE(aa.hourly_rate, 0)::numeric AS hourly_rate
       FROM teacher_shifts ts
       JOIN users u ON ts.user_id = u.id
       LEFT JOIN afterschool_assignments aa ON ts.user_id = aa.user_id
       WHERE ts.shift_date BETWEEN $1 AND $2
       ORDER BY COALESCE(u.last_name, u.cognome) ASC, ts.shift_date ASC, ts.start_time ASC`,
      [fromDate, toDate]
    );

    const afterschoolTeachersMap = {};
    let afterschoolGrandTotalHours = 0;
    let afterschoolGrandTotalCost = 0;

    for (const shift of shiftsRes.rows) {
      const hours = calculateShiftHours(shift.start_time, shift.end_time);
      const rate = Number(shift.hourly_rate || 0);
      const cost = hours * rate;

      afterschoolGrandTotalHours += hours;
      afterschoolGrandTotalCost += cost;

      if (!afterschoolTeachersMap[shift.user_id]) {
        afterschoolTeachersMap[shift.user_id] = {
          user_id: shift.user_id,
          first_name: shift.first_name,
          last_name: shift.last_name,
          teacher_name: `${shift.first_name} ${shift.last_name}`.trim(),
          email: shift.email || '',
          phone: shift.phone || '',
          hourly_rate: rate,
          shifts_count: 0,
          total_hours: 0,
          total_cost: 0,
          shifts: []
        };
      }

      afterschoolTeachersMap[shift.user_id].shifts_count++;
      afterschoolTeachersMap[shift.user_id].total_hours += hours;
      afterschoolTeachersMap[shift.user_id].total_cost += cost;
      afterschoolTeachersMap[shift.user_id].shifts.push({
        id: shift.id,
        shift_date: formatDateStr(shift.shift_date),
        start_time: shift.start_time,
        end_time: shift.end_time,
        hours: Number(hours.toFixed(2)),
        rate,
        cost: Number(cost.toFixed(2)),
        notes: shift.notes || ''
      });
    }

    const afterschoolTeachersList = Object.values(afterschoolTeachersMap).map(t => ({
      ...t,
      total_hours: Number(t.total_hours.toFixed(2)),
      total_cost: Number(t.total_cost.toFixed(2))
    }));

    // 3. Costo Docenti Corsi Terminati nel Mese Selezionato (con is_concluded + effective_end_date + paid_compensation)
    const todayStr = new Date().toISOString().slice(0, 10);
    const allCoursesRes = await client.query(
      `SELECT p.id AS project_id, p.title, p.type, p.location, p.start_date, p.end_date,
              p.is_manually_closed, p.closed_at
       FROM projects p
       WHERE p.type != 'DOPOSCUOLA'
       ORDER BY p.title ASC`
    );

    const concludedCoursesInMonth = [];
    for (const c of allCoursesRes.rows) {
      const startDate = formatDateStr(c.start_date);
      const endDate = formatDateStr(c.end_date);
      const closedAt = formatDateStr(c.closed_at);
      const isManuallyClosed = Boolean(c.is_manually_closed);
      const isConcluded = isManuallyClosed || (Boolean(endDate) && endDate < todayStr);
      const effectiveEndDate = isManuallyClosed ? (closedAt || endDate) : endDate;

      if (isConcluded && effectiveEndDate && effectiveEndDate >= fromDate && effectiveEndDate <= toDate) {
        concludedCoursesInMonth.push({
          ...c,
          start_date: startDate,
          end_date: endDate,
          closed_at: closedAt,
          is_manually_closed: isManuallyClosed,
          is_concluded: isConcluded,
          effective_end_date: effectiveEndDate
        });
      }
    }

    const finishedCoursesMap = {};
    let finishedCoursesGrandTotalHours = 0;
    let finishedCoursesGrandAgreed = 0;
    let finishedCoursesGrandPaid = 0;

    if (concludedCoursesInMonth.length > 0) {
      const concludedIds = concludedCoursesInMonth.map(c => c.project_id);
      const [ptRes, tpRes] = await Promise.all([
        client.query(
          `SELECT pt.project_id, pt.user_id, pt.hourly_rate, pt.assigned_hours,
                  COALESCE(u.first_name, u.nome) AS first_name,
                  COALESCE(u.last_name, u.cognome) AS last_name,
                  u.email, u.phone
           FROM project_teachers pt
           JOIN users u ON pt.user_id = u.id
           WHERE pt.project_id = ANY($1::uuid[])
           ORDER BY COALESCE(u.last_name, u.cognome) ASC`,
          [concludedIds]
        ),
        client.query(
          `SELECT ctp.project_id, ctp.user_id, COALESCE(SUM(ctp.amount), 0)::numeric AS paid_amount,
                  COALESCE(u.first_name, u.nome) AS first_name,
                  COALESCE(u.last_name, u.cognome) AS last_name,
                  u.email, u.phone
           FROM course_teacher_payments ctp
           JOIN users u ON ctp.user_id = u.id
           WHERE ctp.project_id = ANY($1::uuid[])
           GROUP BY ctp.project_id, ctp.user_id, u.first_name, u.nome, u.last_name, u.cognome, u.email, u.phone`,
          [concludedIds]
        )
      ]);

      for (const c of concludedCoursesInMonth) {
        finishedCoursesMap[c.project_id] = {
          project_id: c.project_id,
          title: c.title,
          type: c.type,
          location: c.location || '',
          start_date: c.start_date,
          end_date: c.end_date,
          is_manually_closed: c.is_manually_closed,
          closed_at: c.closed_at,
          is_concluded: c.is_concluded,
          effective_end_date: c.effective_end_date,
          total_hours: 0,
          total_cost: 0,
          agreed_compensation: 0,
          paid_compensation: 0,
          teachersMap: {}
        };
      }

      for (const row of ptRes.rows) {
        const entry = finishedCoursesMap[row.project_id];
        if (!entry) continue;
        const hours = Number(row.assigned_hours || 0);
        const rate = Number(row.hourly_rate || 0);
        const agreed = Number((hours * rate).toFixed(2));

        entry.total_hours += hours;
        entry.total_cost += agreed;
        entry.agreed_compensation += agreed;
        finishedCoursesGrandTotalHours += hours;
        finishedCoursesGrandAgreed += agreed;

        entry.teachersMap[row.user_id] = {
          user_id: row.user_id,
          first_name: row.first_name,
          last_name: row.last_name,
          teacher_name: `${row.first_name} ${row.last_name}`.trim(),
          email: row.email || '',
          phone: row.phone || '',
          hourly_rate: rate,
          assigned_hours: hours,
          total_cost: agreed,
          agreed_compensation: agreed,
          paid_compensation: 0
        };
      }

      for (const row of tpRes.rows) {
        const entry = finishedCoursesMap[row.project_id];
        if (!entry) continue;
        const paid = Number(Number(row.paid_amount || 0).toFixed(2));
        entry.paid_compensation += paid;
        finishedCoursesGrandPaid += paid;

        if (!entry.teachersMap[row.user_id]) {
          entry.teachersMap[row.user_id] = {
            user_id: row.user_id,
            first_name: row.first_name,
            last_name: row.last_name,
            teacher_name: `${row.first_name} ${row.last_name}`.trim(),
            email: row.email || '',
            phone: row.phone || '',
            hourly_rate: 0,
            assigned_hours: 0,
            total_cost: 0,
            agreed_compensation: 0,
            paid_compensation: paid
          };
        } else {
          entry.teachersMap[row.user_id].paid_compensation = Number(
            (entry.teachersMap[row.user_id].paid_compensation + paid).toFixed(2)
          );
        }
      }
    }

    const finishedCoursesList = Object.values(finishedCoursesMap).map(c => ({
      project_id: c.project_id,
      title: c.title,
      type: c.type,
      location: c.location,
      start_date: c.start_date,
      end_date: c.end_date,
      is_manually_closed: c.is_manually_closed,
      closed_at: c.closed_at,
      is_concluded: c.is_concluded,
      effective_end_date: c.effective_end_date,
      total_hours: Number(c.total_hours.toFixed(2)),
      total_cost: Number(c.agreed_compensation.toFixed(2)),
      agreed_compensation: Number(c.agreed_compensation.toFixed(2)),
      paid_compensation: Number(c.paid_compensation.toFixed(2)),
      teachers: Object.values(c.teachersMap)
    }));

    // 4. Note Spese Doposcuola (Mensa / Altro) nel Mese Selezionato
    const afterschoolRepository = require('../repositories/afterschoolRepository');
    const expensesList = await afterschoolRepository.findExpenses({
      fromDate,
      toDate
    });

    let totalMensaExpenses = 0;
    let totalAltroExpenses = 0;
    for (const exp of expensesList) {
      if (exp.category === 'MENSA') {
        totalMensaExpenses += Number(exp.amount || 0);
      } else {
        totalAltroExpenses += Number(exp.amount || 0);
      }
    }
    const totalAfterschoolExpenses = totalMensaExpenses + totalAltroExpenses;

    return sendSuccess(res, 200, {
      year: y,
      month: m,
      from: fromDate,
      to: toDate,
      students_meals: studentsMeals,
      afterschool_teachers: {
        summary: {
          total_teachers: afterschoolTeachersList.length,
          total_hours: Number(afterschoolGrandTotalHours.toFixed(2)),
          total_cost: Number(afterschoolGrandTotalCost.toFixed(2))
        },
        teachers: afterschoolTeachersList
      },
      afterschool_expenses: {
        summary: {
          total_mensa: Number(totalMensaExpenses.toFixed(2)),
          total_altro: Number(totalAltroExpenses.toFixed(2)),
          total_expenses: Number(totalAfterschoolExpenses.toFixed(2)),
          total_afterschool_cost: Number((afterschoolGrandTotalCost + totalAfterschoolExpenses).toFixed(2)),
          count: expensesList.length
        },
        expenses: expensesList
      },
      finished_courses_teachers: {
        summary: {
          total_courses: finishedCoursesList.length,
          total_hours: Number(finishedCoursesGrandTotalHours.toFixed(2)),
          total_cost: Number(finishedCoursesGrandAgreed.toFixed(2)),
          agreed_compensation: Number(finishedCoursesGrandAgreed.toFixed(2)),
          paid_compensation: Number(finishedCoursesGrandPaid.toFixed(2))
        },
        courses: finishedCoursesList
      }
    });

  } catch (error) {
    next(error);
  } finally {
    client.release();
  }
};

const round2 = (val) => Number(Number(val || 0).toFixed(2));

const buildAfterschoolStudentSummaryData = async (studentId, year, month) => {
  const paymentRepo = require('../repositories/paymentRepository');
  const y = parseInt(year, 10);
  const m = parseInt(month, 10);
  const fromDate = `${y}-${String(m).padStart(2, '0')}-01`;
  const lastDay = new Date(y, m, 0).getDate();
  const toDate = `${y}-${String(m).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;

  const billing = await paymentRepo.getMonthlyStudentBilling(y, m);
  const billingRow = (billing.students || []).find(
    (s) => String(s.student_id) === String(studentId)
  );
  if (!billingRow) {
    return null;
  }

  const canonicalStudentId = billingRow.student_id;
  const client = await db.getPool().connect();
  try {
    const [tutorRes, attendancesRes, allocationsRes, paymentsRes] = await Promise.all([
      client.query(
        `SELECT nome, cognome, telefono, email
         FROM tutors
         WHERE student_id = $1
         ORDER BY is_main_contact DESC, created_at ASC
         LIMIT 1`,
        [canonicalStudentId]
      ),
      client.query(
        `SELECT date, status, is_present, canteen_used, COALESCE(notes, '') AS notes
         FROM attendances
         WHERE student_id = $1 AND date BETWEEN $2 AND $3
         ORDER BY date ASC`,
        [canonicalStudentId, fromDate, toDate]
      ),
      client.query(
        `SELECT a.allocation_type, COALESCE(SUM(a.amount), 0) AS allocated_amount
         FROM afterschool_payment_allocations a
         JOIN afterschool_payments p ON p.id = a.payment_id
         WHERE p.student_id = $1
           AND a.ref_year = $2
           AND a.ref_month = $3
           AND a.allocation_type IN ('EXTRA', 'MEALS')
         GROUP BY a.allocation_type`,
        [canonicalStudentId, y, m]
      ),
      client.query(
        `SELECT id, payment_date, total_amount, payment_method, receipt_reference, notes
         FROM afterschool_payments
         WHERE student_id = $1 AND payment_date BETWEEN $2 AND $3
         ORDER BY payment_date ASC, created_at ASC`,
        [canonicalStudentId, fromDate, toDate]
      )
    ]);

    const assignedPackages = Array.isArray(billingRow.assigned_packages) ? billingRow.assigned_packages : [];
    let paidCoveredDays = 0;
    let unpaidCoveredDays = 0;
    let packagesPaidTotal = 0;
    let packagesUnpaidTotal = 0;

    for (const pkg of assignedPackages) {
      const cov = parseInt(pkg.covered_days || 0, 10) || 0;
      const amt = Number(pkg.amount_paid || 0);
      if (pkg.is_paid) {
        paidCoveredDays += cov;
        packagesPaidTotal += amt;
      } else {
        unpaidCoveredDays += cov;
        packagesUnpaidTotal += amt;
      }
    }

    const totalCoveredDays = paidCoveredDays + unpaidCoveredDays;
    const packagesTotal = round2(packagesPaidTotal + packagesUnpaidTotal);
    packagesPaidTotal = round2(packagesPaidTotal);
    packagesUnpaidTotal = round2(packagesUnpaidTotal);

    const dailyAttendances = (attendancesRes.rows || []).map((row) => {
      const normalizedStatus = row.status || (row.is_present ? 'PRESENT' : 'ABSENT');
      return {
        date: formatDateStr(row.date),
        status: normalizedStatus,
        is_present: normalizedStatus === 'PRESENT',
        canteen_used: Boolean(row.canteen_used),
        notes: row.notes || ''
      };
    });

    const daysPresent = dailyAttendances.filter((d) => d.status === 'PRESENT').length;
    const daysAbsent = dailyAttendances.filter((d) => d.status === 'ABSENT').length;
    const extraDaysCount = Math.max(0, daysPresent - totalCoveredDays);
    const mealsCount = dailyAttendances.filter((d) => d.status === 'PRESENT' && d.canteen_used).length;

    let extraAllocated = 0;
    let mealsAllocated = 0;
    for (const a of allocationsRes.rows || []) {
      if (a.allocation_type === 'EXTRA') extraAllocated = Number(a.allocated_amount || 0);
      if (a.allocation_type === 'MEALS') mealsAllocated = Number(a.allocated_amount || 0);
    }

    const extraDaysTotal = round2(billingRow.extra_days_total);
    extraAllocated = round2(extraAllocated);
    const extraResidual = round2(Math.max(0, extraDaysTotal - extraAllocated));
    const extraPaid = extraDaysCount === 0
      ? false
      : (Boolean(billingRow.extra_paid) || extraResidual <= 0);

    const mealsTotal = round2(billingRow.meals_total);
    mealsAllocated = round2(mealsAllocated);
    const mealsResidual = round2(Math.max(0, mealsTotal - mealsAllocated));
    const mealsPaid = mealsCount > 0 && (Boolean(billingRow.meals_paid) || mealsResidual <= 0);

    let mealsPaidCount = 0;
    if (mealsCount > 0) {
      if (mealsPaid) {
        mealsPaidCount = mealsCount;
      } else if (mealsAllocated > 0 && mealsTotal > 0) {
        const effectiveUnitMealPrice = mealsTotal / mealsCount;
        mealsPaidCount = Math.min(mealsCount, Math.floor((mealsAllocated + 1e-6) / effectiveUnitMealPrice));
      }
    }

    const tutorRow = tutorRes.rows?.[0] || null;
    const mainTutor = tutorRow
      ? {
          full_name: `${tutorRow.nome || ''} ${tutorRow.cognome || ''}`.trim(),
          phone: tutorRow.telefono || '',
          email: tutorRow.email || ''
        }
      : null;

    const payments = (paymentsRes.rows || []).map((p) => ({
      id: p.id,
      payment_date: formatDateStr(p.payment_date),
      total_amount: round2(p.total_amount),
      payment_method: p.payment_method,
      receipt_reference: p.receipt_reference || null,
      notes: p.notes || null
    }));

    return {
      period: {
        year: y,
        month: m,
        from: fromDate,
        to: toDate
      },
      student: {
        id: canonicalStudentId,
        first_name: billingRow.first_name,
        last_name: billingRow.last_name,
        school: billingRow.school || '',
        main_tutor: mainTutor
      },
      metrics: {
        paid_covered_days: paidCoveredDays,
        unpaid_covered_days: unpaidCoveredDays,
        total_covered_days: totalCoveredDays,
        days_present: daysPresent,
        extra_days_count: extraDaysCount,
        days_absent: daysAbsent,
        meals_count: mealsCount,
        meals_paid_count: mealsPaidCount,
        meals_paid: mealsPaid
      },
      financials: {
        packages_total: packagesTotal,
        packages_paid_total: packagesPaidTotal,
        packages_unpaid_total: packagesUnpaidTotal,
        extra_days_total: extraDaysTotal,
        extra_allocated: extraAllocated,
        extra_residual: extraResidual,
        extra_paid: extraPaid,
        meals_total: mealsTotal,
        meals_allocated: mealsAllocated,
        meals_residual: mealsResidual,
        arrears_total: round2(billingRow.arrears?.total_arrears),
        opening_balance_total: round2(billingRow.opening_balance?.total_due),
        total_due_month: round2(billingRow.total_due_month)
      },
      unit_rates: {
        one_off_fee: round2(billing.unit_rates?.one_off_fee ?? billingRow.extra_days_unit_fee ?? 0),
        meal_fee_student: round2(billing.unit_rates?.meal_fee_student ?? billingRow.meal_unit_fee ?? 0)
      },
      assigned_packages: assignedPackages,
      payments,
      daily_attendances: dailyAttendances
    };
  } finally {
    client.release();
  }
};

const parseStudentSummaryParams = (source) => {
  const studentId = source?.student_id;
  const y = parseInt(source?.year, 10);
  const m = parseInt(source?.month, 10);

  if (!studentId || String(studentId).trim() === '') {
    return { error: "Parametro 'student_id' obbligatorio." };
  }
  if (isNaN(y) || isNaN(m) || m < 1 || m > 12) {
    return { error: "Parametri 'year' e 'month' obbligatori e validi (month: 1-12)." };
  }

  return { studentId: String(studentId).trim(), year: y, month: m };
};

/**
 * GET /api/reports/afterschool-student-summary?student_id=...&year=YYYY&month=MM
 */
exports.getAfterschoolStudentSummary = async (req, res, next) => {
  const parsed = parseStudentSummaryParams(req.query);
  if (parsed.error) {
    return sendError(res, 400, parsed.error);
  }

  try {
    const summary = await buildAfterschoolStudentSummaryData(parsed.studentId, parsed.year, parsed.month);
    if (!summary) {
      return sendError(res, 404, 'Studente non trovato.');
    }
    return sendSuccess(res, 200, summary);
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/reports/afterschool-student-summary/pdf
 * Body: { student_id, year, month, include_amounts = true, family_notes = '' }
 */
exports.exportAfterschoolStudentSummaryPdf = async (req, res, next) => {
  const parsed = parseStudentSummaryParams(req.body);
  if (parsed.error) {
    return sendError(res, 400, parsed.error);
  }

  const includeAmounts = req.body?.include_amounts !== false;
  const rawNotes = typeof req.body?.family_notes === 'string' ? req.body.family_notes.trim().slice(0, 1500) : '';

  try {
    const summary = await buildAfterschoolStudentSummaryData(parsed.studentId, parsed.year, parsed.month);
    if (!summary) {
      return sendError(res, 404, 'Studente non trovato.');
    }

    const {
      buildStudentSummaryFilename,
      buildStudentSummaryPdfBuffer
    } = require('../utils/studentSummaryPdf');

    const pdfBuffer = await buildStudentSummaryPdfBuffer(summary, {
      includeAmounts,
      familyNotes: rawNotes
    });
    const filename = buildStudentSummaryFilename(summary);

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Content-Length', pdfBuffer.length);
    return res.status(200).send(pdfBuffer);
  } catch (error) {
    next(error);
  }
};

