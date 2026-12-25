const db = require('../config/database');
const mealTariffRepo = require('./mealTariffRepository');

const ALLOWED_PAYMENT_METHODS = new Set(['CONTANTI', 'POS', 'BONIFICO']);
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const createHttpError = (status, message) => {
  const err = new Error(message);
  err.status = status;
  return err;
};

const formatDateOnly = (val) => {
  if (!val) return null;
  if (typeof val === 'string') return val.slice(0, 10);
  if (val instanceof Date) return val.toISOString().slice(0, 10);
  return String(val).slice(0, 10);
};

const isValidDateString = (val) => {
  if (typeof val !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(val)) return false;
  const parsed = new Date(`${val}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === val;
};

const getMonthRange = (year, month) => {
  const y = parseInt(year, 10);
  const m = parseInt(month, 10);
  const fromDate = `${y}-${String(m).padStart(2, '0')}-01`;
  const lastDay = new Date(y, m, 0).getDate();
  const toDate = `${y}-${String(m).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
  return { y, m, fromDate, toDate };
};

const resolveOneOffFeeForDate = (oneOffTariffs, dateStr, fallback = 15.00) => {
  const target = formatDateOnly(dateStr);
  for (const t of oneOffTariffs) {
    const vf = formatDateOnly(t.valid_from);
    const vt = formatDateOnly(t.valid_to);
    if (vf && vt && vf <= target && vt >= target) {
      return Number(t.price);
    }
  }
  return fallback;
};

const computePeriodAccruedAndAllocated = async (client, studentId, year, month, oneOffTariffs, allMealTariffs, defaultMealFee) => {
  const { y, m, fromDate, toDate } = getMonthRange(year, month);

  const covRes = await client.query(
    `SELECT COALESCE(SUM(covered_days), 0) AS total_covered_days
     FROM student_monthly_tariffs
     WHERE student_id = $1 AND year = $2 AND month = $3`,
    [studentId, y, m]
  );
  const coveredDays = Number(covRes.rows[0]?.total_covered_days || 0);

  const attRes = await client.query(
    `SELECT date, canteen_used
     FROM attendances
     WHERE student_id = $1 AND date BETWEEN $2 AND $3 AND status = 'PRESENT'`,
    [studentId, fromDate, toDate]
  );

  const daysPresent = attRes.rows.length;
  const extraDays = Math.max(0, daysPresent - coveredDays);
  const oneOffFee = resolveOneOffFeeForDate(oneOffTariffs, fromDate, 15.00);
  const extraAccrued = Number((extraDays * oneOffFee).toFixed(2));

  let mealsCount = 0;
  let mealsAccrued = 0;
  for (const row of attRes.rows) {
    if (row.canteen_used) {
      mealsCount += 1;
      const unitPrice = mealTariffRepo.resolveTariffForDate(allMealTariffs, row.date, defaultMealFee);
      mealsAccrued += unitPrice;
    }
  }
  mealsAccrued = Number(mealsAccrued.toFixed(2));

  const allocRes = await client.query(
    `SELECT a.allocation_type, COALESCE(SUM(a.amount), 0) AS allocated_amount
     FROM afterschool_payment_allocations a
     JOIN afterschool_payments p ON p.id = a.payment_id
     WHERE p.student_id = $1
       AND a.ref_year = $2
       AND a.ref_month = $3
       AND a.allocation_type IN ('EXTRA', 'MEALS')
     GROUP BY a.allocation_type`,
    [studentId, y, m]
  );

  let extraAllocated = 0;
  let mealsAllocated = 0;
  for (const a of allocRes.rows) {
    if (a.allocation_type === 'EXTRA') extraAllocated = Number(a.allocated_amount || 0);
    if (a.allocation_type === 'MEALS') mealsAllocated = Number(a.allocated_amount || 0);
  }

  return {
    extraDays,
    extraAccrued,
    extraAllocated: Number(extraAllocated.toFixed(2)),
    extraResidual: Number(Math.max(0, extraAccrued - extraAllocated).toFixed(2)),
    mealsCount,
    mealsAccrued,
    mealsAllocated: Number(mealsAllocated.toFixed(2)),
    mealsResidual: Number(Math.max(0, mealsAccrued - mealsAllocated).toFixed(2))
  };
};

class PaymentRepository {
  /**
   * Recupera il prospetto completo dei pagamenti per studenti per mese e anno
   */
  async getMonthlyStudentBilling(year, month) {
    const y = parseInt(year, 10);
    const m = parseInt(month, 10);

    const fromDate = `${y}-${String(m).padStart(2, '0')}-01`;
    const lastDay = new Date(y, m, 0).getDate();
    const toDate = `${y}-${String(m).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;

    const prevYear = m === 1 ? y - 1 : y;
    const prevMonth = m === 1 ? 12 : m - 1;
    const prevFromDate = `${prevYear}-${String(prevMonth).padStart(2, '0')}-01`;
    const prevLastDay = new Date(prevYear, prevMonth, 0).getDate();
    const prevToDate = `${prevYear}-${String(prevMonth).padStart(2, '0')}-${String(prevLastDay).padStart(2, '0')}`;

    // 1. Recupera tutte le tariffe 'ONE_OFF' e tariffa pasto da meal_tariffs
    const oneOffAllRes = await db.query(
      `SELECT t.price, t.valid_from, t.valid_to
       FROM afterschool_packages p
       JOIN afterschool_tariffs t ON p.id = t.package_id
       WHERE p.code = 'ONE_OFF'
       ORDER BY t.valid_from DESC`
    );
    const oneOffTariffs = oneOffAllRes.rows;
    const oneOffFee = resolveOneOffFeeForDate(oneOffTariffs, fromDate, 15.00);
    const prevOneOffFee = resolveOneOffFeeForDate(oneOffTariffs, prevFromDate, oneOffFee);

    const allMealTariffs = await mealTariffRepo.findAll();
    const mealFee = mealTariffRepo.resolveTariffForDate(allMealTariffs, toDate, 5.50);

    // 1b. Chiusure straordinarie del mese
    const closuresRes = await db.query(
      `SELECT id, date, title, notes
       FROM closure_days
       WHERE date BETWEEN $1 AND $2
       ORDER BY date ASC`,
      [fromDate, toDate]
    );
    const closures = closuresRes.rows.map(c => ({
      id: c.id,
      date: formatDateOnly(c.date),
      title: c.title,
      notes: c.notes || null
    }));

    // 2. Tutti gli studenti
    const studentsRes = await db.query(
      `SELECT s.id, s.nome AS first_name, s.cognome AS last_name, s.scuola
       FROM students s
       ORDER BY s.cognome ASC, s.nome ASC`
    );

    // 3. Pacchetti assegnati per l'anno/mese
    const assignedTariffsRes = await db.query(
      `SELECT smt.id, smt.student_id, smt.year, smt.month,
              smt.package_id, p.name AS package_name, p.code AS package_code,
              smt.tariff_id, smt.amount_paid, smt.covered_days,
              smt.is_paid, smt.paid_at,
              smt.assigned_at, smt.notes
       FROM student_monthly_tariffs smt
       JOIN afterschool_packages p ON smt.package_id = p.id
       WHERE smt.year = $1 AND smt.month = $2
       ORDER BY smt.assigned_at ASC`,
      [y, m]
    );

    // Mappa pacchetti per studente
    const packagesByStudent = new Map();
    for (const t of assignedTariffsRes.rows) {
      if (!packagesByStudent.has(t.student_id)) {
        packagesByStudent.set(t.student_id, []);
      }
      packagesByStudent.get(t.student_id).push({
        id: t.id,
        student_id: t.student_id,
        year: Number(t.year),
        month: Number(t.month),
        package_id: t.package_id,
        package_name: t.package_name,
        package_code: t.package_code,
        tariff_id: t.tariff_id,
        amount_paid: Number(t.amount_paid),
        covered_days: Number(t.covered_days),
        is_paid: Boolean(t.is_paid),
        paid_at: formatDateOnly(t.paid_at),
        assigned_at: t.assigned_at,
        notes: t.notes
      });
    }

    // 4. Presenze e Pasti nel mese da attendances (SOLO status = 'PRESENT')
    const attendancesRes = await db.query(
      `SELECT student_id,
              COUNT(CASE WHEN status = 'PRESENT' THEN 1 END) AS days_present,
              COUNT(CASE WHEN status = 'PRESENT' AND canteen_used = true THEN 1 END) AS meals_count
       FROM attendances
       WHERE date BETWEEN $1 AND $2
       GROUP BY student_id`,
      [fromDate, toDate]
    );
    const mealDatesRes = await db.query(
      `SELECT student_id, date
       FROM attendances
       WHERE date BETWEEN $1 AND $2 AND status = 'PRESENT' AND canteen_used = true`,
      [fromDate, toDate]
    );
    const mealsTotalByStudent = new Map();
    for (const mRow of mealDatesRes.rows) {
      const unitPrice = mealTariffRepo.resolveTariffForDate(allMealTariffs, mRow.date, mealFee);
      mealsTotalByStudent.set(
        mRow.student_id,
        Number(((mealsTotalByStudent.get(mRow.student_id) || 0) + unitPrice).toFixed(2))
      );
    }

    const attendancesByStudent = new Map();
    for (const att of attendancesRes.rows) {
      attendancesByStudent.set(att.student_id, {
        days_present: Number(att.days_present || 0),
        meals_count: Number(att.meals_count || 0),
        meals_total: mealsTotalByStudent.get(att.student_id) || 0
      });
    }

    // 5. Saldi esistenti da student_monthly_settlements
    const settlementsRes = await db.query(
      `SELECT student_id, extra_paid, extra_paid_at, meals_paid, meals_paid_at, payment_method, notes
       FROM student_monthly_settlements
       WHERE year = $1 AND month = $2`,
      [y, m]
    );
    const settlementsByStudent = new Map();
    for (const set of settlementsRes.rows) {
      settlementsByStudent.set(set.student_id, set);
    }

    // 5b. Dati mese precedente per calcolo pendenze (pasti + giorni extra non saldati del mese precedente)
    const prevTariffsRes = await db.query(
      `SELECT student_id, COALESCE(SUM(covered_days), 0) AS total_covered_days
       FROM student_monthly_tariffs
       WHERE year = $1 AND month = $2
       GROUP BY student_id`,
      [prevYear, prevMonth]
    );
    const prevCoveredByStudent = new Map();
    for (const r of prevTariffsRes.rows) {
      prevCoveredByStudent.set(r.student_id, Number(r.total_covered_days || 0));
    }

    const prevAttendancesRes = await db.query(
      `SELECT student_id,
              COUNT(CASE WHEN status = 'PRESENT' THEN 1 END) AS days_present,
              COUNT(CASE WHEN status = 'PRESENT' AND canteen_used = true THEN 1 END) AS meals_count
       FROM attendances
       WHERE date BETWEEN $1 AND $2
       GROUP BY student_id`,
      [prevFromDate, prevToDate]
    );
    const prevMealDatesRes = await db.query(
      `SELECT student_id, date
       FROM attendances
       WHERE date BETWEEN $1 AND $2 AND status = 'PRESENT' AND canteen_used = true`,
      [prevFromDate, prevToDate]
    );
    const prevMealsTotalByStudent = new Map();
    for (const mRow of prevMealDatesRes.rows) {
      const unitPrice = mealTariffRepo.resolveTariffForDate(allMealTariffs, mRow.date, mealFee);
      prevMealsTotalByStudent.set(
        mRow.student_id,
        Number(((prevMealsTotalByStudent.get(mRow.student_id) || 0) + unitPrice).toFixed(2))
      );
    }

    const prevAttendancesByStudent = new Map();
    for (const att of prevAttendancesRes.rows) {
      prevAttendancesByStudent.set(att.student_id, {
        days_present: Number(att.days_present || 0),
        meals_count: Number(att.meals_count || 0),
        meals_total: prevMealsTotalByStudent.get(att.student_id) || 0
      });
    }

    const prevSettlementsRes = await db.query(
      `SELECT student_id, extra_paid, meals_paid
       FROM student_monthly_settlements
       WHERE year = $1 AND month = $2`,
      [prevYear, prevMonth]
    );
    const prevSettlementsByStudent = new Map();
    for (const set of prevSettlementsRes.rows) {
      prevSettlementsByStudent.set(set.student_id, set);
    }

    // 5c. Arretrati storici su tutti i periodi precedenti (py, pm) < (y, m)
    const unpaidPriorTariffsRes = await db.query(
      `SELECT smt.id, smt.student_id, smt.year, smt.month,
              smt.package_id, p.name AS package_name, p.code AS package_code,
              smt.tariff_id, smt.amount_paid, smt.covered_days,
              smt.is_paid, smt.paid_at, smt.assigned_at, smt.notes
       FROM student_monthly_tariffs smt
       JOIN afterschool_packages p ON smt.package_id = p.id
       WHERE smt.is_paid = false
         AND (smt.year < $1 OR (smt.year = $1 AND smt.month < $2))
       ORDER BY smt.year ASC, smt.month ASC, smt.assigned_at ASC`,
      [y, m]
    );
    const unpaidPriorByStudent = new Map();
    for (const t of unpaidPriorTariffsRes.rows) {
      if (!unpaidPriorByStudent.has(t.student_id)) {
        unpaidPriorByStudent.set(t.student_id, []);
      }
      unpaidPriorByStudent.get(t.student_id).push({
        id: t.id,
        student_id: t.student_id,
        year: Number(t.year),
        month: Number(t.month),
        package_id: t.package_id,
        package_name: t.package_name,
        package_code: t.package_code,
        tariff_id: t.tariff_id,
        amount_paid: Number(t.amount_paid),
        covered_days: Number(t.covered_days),
        is_paid: Boolean(t.is_paid),
        paid_at: formatDateOnly(t.paid_at),
        assigned_at: t.assigned_at,
        notes: t.notes
      });
    }

    const priorCoveredRes = await db.query(
      `SELECT student_id, year, month, COALESCE(SUM(covered_days), 0) AS total_covered_days
       FROM student_monthly_tariffs
       WHERE year < $1 OR (year = $1 AND month < $2)
       GROUP BY student_id, year, month`,
      [y, m]
    );
    const priorCoveredMap = new Map();
    for (const r of priorCoveredRes.rows) {
      priorCoveredMap.set(`${r.student_id}|${Number(r.year)}|${Number(r.month)}`, Number(r.total_covered_days || 0));
    }

    const priorAttRes = await db.query(
      `SELECT student_id, date, canteen_used
       FROM attendances
       WHERE date < $1 AND status = 'PRESENT'`,
      [fromDate]
    );
    const priorAccruedMap = new Map();
    for (const row of priorAttRes.rows) {
      const dStr = formatDateOnly(row.date);
      const py = Number(dStr.slice(0, 4));
      const pm = Number(dStr.slice(5, 7));
      const key = `${row.student_id}|${py}|${pm}`;
      if (!priorAccruedMap.has(key)) {
        priorAccruedMap.set(key, {
          student_id: row.student_id,
          year: py,
          month: pm,
          days_present: 0,
          meals_count: 0,
          meals_accrued: 0
        });
      }
      const entry = priorAccruedMap.get(key);
      entry.days_present += 1;
      if (row.canteen_used) {
        entry.meals_count += 1;
        entry.meals_accrued += mealTariffRepo.resolveTariffForDate(allMealTariffs, dStr, mealFee);
      }
    }

    const priorAllocRes = await db.query(
      `SELECT p.student_id, a.allocation_type, a.ref_year, a.ref_month, COALESCE(SUM(a.amount), 0) AS allocated_amount
       FROM afterschool_payment_allocations a
       JOIN afterschool_payments p ON p.id = a.payment_id
       WHERE a.allocation_type IN ('EXTRA', 'MEALS')
         AND (a.ref_year < $1 OR (a.ref_year = $1 AND a.ref_month < $2))
       GROUP BY p.student_id, a.allocation_type, a.ref_year, a.ref_month`,
      [y, m]
    );
    const priorAllocMap = new Map();
    for (const a of priorAllocRes.rows) {
      priorAllocMap.set(
        `${a.student_id}|${Number(a.ref_year)}|${Number(a.ref_month)}|${a.allocation_type}`,
        Number(a.allocated_amount || 0)
      );
    }

    const arrearsPeriodsByStudent = new Map();
    for (const entry of priorAccruedMap.values()) {
      const covered = priorCoveredMap.get(`${entry.student_id}|${entry.year}|${entry.month}`) || 0;
      const extraDays = Math.max(0, entry.days_present - covered);
      const periodFromDate = `${entry.year}-${String(entry.month).padStart(2, '0')}-01`;
      const periodOneOffFee = resolveOneOffFeeForDate(oneOffTariffs, periodFromDate, oneOffFee);
      const extraAccrued = Number((extraDays * periodOneOffFee).toFixed(2));
      const extraAllocated = priorAllocMap.get(`${entry.student_id}|${entry.year}|${entry.month}|EXTRA`) || 0;
      const extraResidual = Number(Math.max(0, extraAccrued - extraAllocated).toFixed(2));

      const mealsAccrued = Number(entry.meals_accrued.toFixed(2));
      const mealsAllocated = priorAllocMap.get(`${entry.student_id}|${entry.year}|${entry.month}|MEALS`) || 0;
      const mealsResidual = Number(Math.max(0, mealsAccrued - mealsAllocated).toFixed(2));

      const totalResidual = Number((extraResidual + mealsResidual).toFixed(2));
      if (totalResidual > 0) {
        if (!arrearsPeriodsByStudent.has(entry.student_id)) {
          arrearsPeriodsByStudent.set(entry.student_id, []);
        }
        arrearsPeriodsByStudent.get(entry.student_id).push({
          year: entry.year,
          month: entry.month,
          extra_days: extraDays,
          extra_residual: extraResidual,
          meals_count: entry.meals_count,
          meals_residual: mealsResidual,
          total_residual: totalResidual
        });
      }
    }
    for (const periods of arrearsPeriodsByStudent.values()) {
      periods.sort((a, b) => a.year - b.year || a.month - b.month);
    }

    // 5d. Movimenti di cassa per studente (afterschool_payments + allocazioni)
    const movementsRes = await db.query(
      `SELECT id, student_id, payment_date, payment_method, receipt_reference, total_amount, notes, created_by, created_at
       FROM afterschool_payments
       ORDER BY payment_date DESC, created_at DESC`
    );
    const allAllocRes = await db.query(
      `SELECT id, payment_id, allocation_type, tariff_id, ref_year, ref_month, amount, created_at
       FROM afterschool_payment_allocations
       ORDER BY created_at ASC`
    );
    const allocsByPaymentId = new Map();
    for (const a of allAllocRes.rows) {
      if (!allocsByPaymentId.has(a.payment_id)) {
        allocsByPaymentId.set(a.payment_id, []);
      }
      allocsByPaymentId.get(a.payment_id).push({
        id: a.id,
        payment_id: a.payment_id,
        allocation_type: a.allocation_type,
        tariff_id: a.tariff_id || null,
        ref_year: Number(a.ref_year),
        ref_month: Number(a.ref_month),
        amount: Number(a.amount),
        created_at: a.created_at
      });
    }
    const movementsByStudent = new Map();
    for (const mov of movementsRes.rows) {
      if (!movementsByStudent.has(mov.student_id)) {
        movementsByStudent.set(mov.student_id, []);
      }
      movementsByStudent.get(mov.student_id).push({
        id: mov.id,
        student_id: mov.student_id,
        payment_date: formatDateOnly(mov.payment_date),
        payment_method: mov.payment_method,
        receipt_reference: mov.receipt_reference || null,
        total_amount: Number(mov.total_amount),
        notes: mov.notes || '',
        created_by: mov.created_by || null,
        created_at: mov.created_at,
        allocations: allocsByPaymentId.get(mov.id) || []
      });
    }

    const paymentById = new Map();
    for (const mov of movementsRes.rows) {
      paymentById.set(mov.id, mov);
    }
    const packagePaymentByTariffId = new Map();
    for (const a of allAllocRes.rows) {
      if (a.allocation_type === 'PACKAGE' && a.tariff_id) {
        const pay = paymentById.get(a.payment_id);
        if (pay) {
          packagePaymentByTariffId.set(a.tariff_id, pay);
        }
      }
    }

    // 5e. Giorni con presenze ancora PLANNED (< oggi) nel mese selezionato e nel mese precedente
    const todayStr = new Date().toISOString().slice(0, 10);
    const unconfirmedRes = await db.query(
      `SELECT date, COUNT(*)::int AS count
       FROM attendances
       WHERE date >= $1 AND date <= $2 AND date < $3 AND status = 'PLANNED'
       GROUP BY date
       ORDER BY date ASC`,
      [prevFromDate, toDate, todayStr]
    );
    const unconfirmedDays = unconfirmedRes.rows.map(r => ({
      date: formatDateOnly(r.date),
      count: Number(r.count || 0)
    }));

    // 6. Costruzione lista e calcolo totali
    let totalPackagesRevenue = 0;
    let totalExtraPending = 0;
    let totalExtraCollected = 0;
    let totalMealsPending = 0;
    let totalMealsCollected = 0;

    const studentBillings = studentsRes.rows.map(stu => {
      const assigned = (packagesByStudent.get(stu.id) || []).map(pkg => {
        if (!pkg.is_paid) {
          return {
            ...pkg,
            paid_at: null,
            payment_method: null,
            receipt_reference: null
          };
        }
        const payInfo = packagePaymentByTariffId.get(pkg.id);
        return {
          ...pkg,
          paid_at: pkg.paid_at || (payInfo ? formatDateOnly(payInfo.payment_date) : null),
          payment_method: payInfo ? payInfo.payment_method : null,
          receipt_reference: payInfo ? (payInfo.receipt_reference || null) : null
        };
      });
      const totalPaidPackages = assigned.reduce((acc, p) => acc + p.amount_paid, 0);
      const totalCoveredDays = assigned.reduce((acc, p) => acc + p.covered_days, 0);

      const att = attendancesByStudent.get(stu.id) || { days_present: 0, meals_count: 0, meals_total: 0 };
      const daysPresent = att.days_present;
      const mealsCount = att.meals_count;

      const extraDaysCount = Math.max(0, daysPresent - totalCoveredDays);
      const extraDaysTotal = Number((extraDaysCount * oneOffFee).toFixed(2));
      const mealsTotal = Number((att.meals_total || 0).toFixed(2));
      const studentMealUnitFee = mealsCount > 0 ? Number((mealsTotal / mealsCount).toFixed(2)) : mealFee;

      const settlement = settlementsByStudent.get(stu.id) || {};
      const extraPaid = !!settlement.extra_paid;
      const extraPaidAt = settlement.extra_paid_at || null;
      const mealsPaid = !!settlement.meals_paid;
      const mealsPaidAt = settlement.meals_paid_at || null;
      const paymentMethod = settlement.payment_method || null;

      // Calcolo pendenza mese precedente
      const prevCoveredDays = prevCoveredByStudent.get(stu.id) || 0;
      const prevAtt = prevAttendancesByStudent.get(stu.id) || { days_present: 0, meals_count: 0, meals_total: 0 };
      const prevExtraDaysCount = Math.max(0, prevAtt.days_present - prevCoveredDays);
      const prevExtraDaysTotal = Number((prevExtraDaysCount * prevOneOffFee).toFixed(2));
      const prevMealsCount = prevAtt.meals_count;
      const prevMealsTotal = Number((prevAtt.meals_total || 0).toFixed(2));
      const prevSettlement = prevSettlementsByStudent.get(stu.id) || {};
      const prevExtraPaid = !!prevSettlement.extra_paid;
      const prevMealsPaid = !!prevSettlement.meals_paid;

      // Aggregazione KPI globali
      totalPackagesRevenue += totalPaidPackages;
      if (extraPaid) {
        totalExtraCollected += extraDaysTotal;
      } else {
        totalExtraPending += extraDaysTotal;
      }

      if (mealsPaid) {
        totalMealsCollected += mealsTotal;
      } else {
        totalMealsPending += mealsTotal;
      }

      const totalDueMonth = Number((totalPaidPackages + extraDaysTotal + mealsTotal).toFixed(2));

      // Calcolo package_alert_state
      let packageAlertState = 'OK';
      if (totalCoveredDays > 0 && daysPresent > totalCoveredDays) {
        packageAlertState = 'OVER_PACKAGE';
      } else if (totalCoveredDays === 0 && daysPresent > 0) {
        packageAlertState = 'NO_PACKAGE';
      }

      // Calcolo arrears & opening_balance
      const unpaidPriorPackages = unpaidPriorByStudent.get(stu.id) || [];
      const arrearsPeriods = arrearsPeriodsByStudent.get(stu.id) || [];
      const unpaidPriorPackagesTotal = unpaidPriorPackages.reduce((acc, p) => acc + p.amount_paid, 0);
      const arrearsPeriodsTotal = arrearsPeriods.reduce((acc, p) => acc + p.total_residual, 0);
      const totalArrears = Number((unpaidPriorPackagesTotal + arrearsPeriodsTotal).toFixed(2));

      const currentUnpaidPackagesTotal = Number(
        assigned
          .filter(p => !p.is_paid)
          .reduce((acc, p) => acc + p.amount_paid, 0)
          .toFixed(2)
      );
      const openingBalanceTotalDue = Number((currentUnpaidPackagesTotal + totalArrears).toFixed(2));

      return {
        student_id: stu.id,
        first_name: stu.first_name,
        last_name: stu.last_name,
        school: stu.scuola,
        assigned_packages: assigned,
        tariffs: assigned,
        total_paid_packages: Number(totalPaidPackages.toFixed(2)),
        total_covered_days: totalCoveredDays,
        days_present: daysPresent,
        extra_days_count: extraDaysCount,
        extra_days_unit_fee: oneOffFee,
        extra_days_total: extraDaysTotal,
        extra_paid: extraPaid,
        extra_paid_at: extraPaidAt,
        meals_count: mealsCount,
        meal_unit_fee: studentMealUnitFee,
        meals_total: mealsTotal,
        meals_paid: mealsPaid,
        meals_paid_at: mealsPaidAt,
        payment_method: paymentMethod,
        total_due_month: totalDueMonth,
        notes: settlement.notes || null,
        package_alert_state: packageAlertState,
        arrears: {
          unpaid_packages: unpaidPriorPackages,
          periods: arrearsPeriods,
          total_arrears: totalArrears
        },
        opening_balance: {
          current_unpaid_packages_total: currentUnpaidPackagesTotal,
          arrears_total: totalArrears,
          total_due: openingBalanceTotalDue
        },
        movements: movementsByStudent.get(stu.id) || [],
        previous_month_pending: {
          year: prevYear,
          month: prevMonth,
          extra_days_count: prevExtraDaysCount,
          extra_days_total: prevExtraDaysTotal,
          extra_paid: prevExtraPaid,
          meals_count: prevMealsCount,
          meals_total: prevMealsTotal,
          meals_paid: prevMealsPaid,
          total_pending: Number(((prevExtraPaid ? 0 : prevExtraDaysTotal) + (prevMealsPaid ? 0 : prevMealsTotal)).toFixed(2)),
          has_pending: (!prevExtraPaid && prevExtraDaysTotal > 0) || (!prevMealsPaid && prevMealsTotal > 0)
        }
      };
    });

    return {
      year: y,
      month: m,
      closures,
      unconfirmed_days: unconfirmedDays,
      unit_rates: {
        one_off_fee: oneOffFee,
        meal_fee_student: mealFee
      },
      totals: {
        total_students: studentsRes.rows.length,
        total_packages_revenue: Number(totalPackagesRevenue.toFixed(2)),
        total_extra_pending: Number(totalExtraPending.toFixed(2)),
        total_extra_collected: Number(totalExtraCollected.toFixed(2)),
        total_meals_pending: Number(totalMealsPending.toFixed(2)),
        total_meals_collected: Number(totalMealsCollected.toFixed(2)),
        grand_total_potential: Number((totalPackagesRevenue + totalExtraPending + totalExtraCollected + totalMealsPending + totalMealsCollected).toFixed(2))
      },
      students: studentBillings
    };
  }

  /**
   * Assegna un pacchetto doposcuola a uno studente per un determinato mese/anno
   */
  async assignTariffToStudent({ student_id, year, month, package_id, notes = null }) {
    const y = parseInt(year, 10);
    const m = parseInt(month, 10);
    const referenceDate = `${y}-${String(m).padStart(2, '0')}-01`;

    // 1. Recupera il pacchetto
    const pkgRes = await db.query('SELECT * FROM afterschool_packages WHERE id = $1', [package_id]);
    if (pkgRes.rows.length === 0) {
      throw new Error('Pacchetto non trovato');
    }
    const pkg = pkgRes.rows[0];

    // 2. Recupera la tariffa attiva per la data
    const tariffRes = await db.query(
      `SELECT * FROM afterschool_tariffs
       WHERE package_id = $1
         AND valid_from <= $2 AND valid_to >= $2
       ORDER BY valid_from DESC LIMIT 1`,
      [package_id, referenceDate]
    );

    if (tariffRes.rows.length === 0) {
      throw new Error('Nessuna tariffa attiva per questo pacchetto nel mese indicato');
    }
    const tariff = tariffRes.rows[0];

    // 3. Inserimento in student_monthly_tariffs (is_paid = false, paid_at = NULL)
    const insertRes = await db.query(
      `INSERT INTO student_monthly_tariffs (student_id, year, month, package_id, tariff_id, amount_paid, covered_days, is_paid, paid_at, notes)
       VALUES ($1, $2, $3, $4, $5, $6, $7, false, NULL, $8)
       RETURNING id, student_id, year, month, package_id, tariff_id, amount_paid, covered_days, is_paid, paid_at, assigned_at, notes, created_at, updated_at`,
      [student_id, y, m, package_id, tariff.id, Number(tariff.price), Number(pkg.monthly_days), notes]
    );

    const row = insertRes.rows[0];
    return {
      ...row,
      amount_paid: Number(row.amount_paid),
      covered_days: Number(row.covered_days),
      is_paid: Boolean(row.is_paid),
      paid_at: formatDateOnly(row.paid_at),
      package_name: pkg.name,
      package_code: pkg.code
    };
  }

  /**
   * Aggiorna le note di un pacchetto assegnato
   */
  async updateStudentTariff(assignmentId, { notes } = {}) {
    const existingRes = await db.query(
      `SELECT id, notes FROM student_monthly_tariffs WHERE id = $1`,
      [assignmentId]
    );
    if (existingRes.rows.length === 0) {
      return null;
    }

    const current = existingRes.rows[0];
    const nextNotes = notes !== undefined ? notes : current.notes;

    await db.query(
      `UPDATE student_monthly_tariffs
       SET notes = $2,
           updated_at = NOW()
       WHERE id = $1`,
      [assignmentId, nextNotes]
    );

    const updatedRes = await db.query(
      `SELECT smt.id, smt.student_id, smt.year, smt.month, smt.package_id, smt.tariff_id,
              smt.amount_paid, smt.covered_days, smt.assigned_at, smt.notes,
              smt.created_at, smt.updated_at,
              p.name AS package_name, p.code AS package_code
       FROM student_monthly_tariffs smt
       JOIN afterschool_packages p ON smt.package_id = p.id
       WHERE smt.id = $1`,
      [assignmentId]
    );

    if (updatedRes.rows.length === 0) return null;
    const row = updatedRes.rows[0];
    return {
      ...row,
      amount_paid: Number(row.amount_paid),
      covered_days: Number(row.covered_days)
    };
  }

  /**
   * Rimuove un pacchetto precedentemente assegnato
   */
  async removeStudentTariff(assignmentId) {
    const res = await db.query(
      `DELETE FROM student_monthly_tariffs WHERE id = $1 RETURNING *`,
      [assignmentId]
    );
    return res.rows[0] || null;
  }

  /**
   * Salda gli extra e/o i pasti per lo studente nel mese specificato
   * delegando atomicamente a collectPayment (afterschool_payments + allocations + settlements).
   */
  async settleMonthlyExtrasAndMeals({
    student_id,
    year,
    month,
    settle_extra = false,
    settle_meals = false,
    payment_method = null,
    payment_date = null,
    receipt_reference = null,
    notes = null,
    created_by = null
  }) {
    const y = parseInt(year, 10);
    const m = parseInt(month, 10);
    if (!student_id) {
      throw createHttpError(400, 'student_id obbligatorio');
    }
    if (Number.isNaN(y) || Number.isNaN(m) || m < 1 || m > 12) {
      throw createHttpError(400, 'Valori year o month non validi');
    }

    const resolvedDate = payment_date && isValidDateString(payment_date)
      ? payment_date
      : new Date().toISOString().slice(0, 10);

    const normalizedMethod = payment_method && String(payment_method).trim()
      ? String(payment_method).trim().toUpperCase()
      : 'CONTANTI';

    const payment = await this.collectPayment({
      student_id,
      payment_date: resolvedDate,
      payment_method: normalizedMethod,
      receipt_reference: receipt_reference || null,
      notes: notes || '',
      tariff_ids: [],
      extra_periods: settle_extra ? [{ year: y, month: m }] : [],
      meals_periods: settle_meals ? [{ year: y, month: m }] : [],
      created_by
    });

    const settlementRes = await db.query(
      `SELECT * FROM student_monthly_settlements WHERE student_id = $1 AND year = $2 AND month = $3`,
      [student_id, y, m]
    );
    const settlement = settlementRes.rows[0] || {};

    return {
      ...settlement,
      payment_id: payment.id,
      payment_date: payment.payment_date,
      payment_method: payment.payment_method,
      total_amount: payment.total_amount,
      allocations: payment.allocations
    };
  }

  /**
   * Registra un incasso di cassa (afterschool_payments) con allocazioni atomiche su voci intere
   */
  async collectPayment({
    student_id,
    payment_date,
    payment_method,
    receipt_reference = null,
    notes = '',
    tariff_ids = [],
    extra_periods = [],
    meals_periods = [],
    created_by = null
  }) {
    if (!student_id) {
      throw createHttpError(400, 'student_id obbligatorio');
    }
    if (!isValidDateString(payment_date)) {
      throw createHttpError(400, 'payment_date obbligatoria in formato YYYY-MM-DD');
    }
    if (!ALLOWED_PAYMENT_METHODS.has(payment_method)) {
      throw createHttpError(400, 'payment_method non valido (ammessi: CONTANTI, POS, BONIFICO)');
    }
    const cleanReceipt = receipt_reference ? String(receipt_reference).trim() : null;
    if (cleanReceipt && cleanReceipt.length > 120) {
      throw createHttpError(400, 'receipt_reference troppo lungo (max 120 caratteri)');
    }

    const uniqueTariffIds = [...new Set((Array.isArray(tariff_ids) ? tariff_ids : []).filter(Boolean))];
    const dedupPeriods = (arr) => {
      const seen = new Set();
      const out = [];
      for (const p of Array.isArray(arr) ? arr : []) {
        const py = parseInt(p?.year, 10);
        const pm = parseInt(p?.month, 10);
        if (Number.isNaN(py) || Number.isNaN(pm) || pm < 1 || pm > 12) {
          throw createHttpError(400, 'Periodo anno/mese non valido');
        }
        const key = `${py}|${pm}`;
        if (!seen.has(key)) {
          seen.add(key);
          out.push({ year: py, month: pm });
        }
      }
      return out;
    };
    const uniqueExtraPeriods = dedupPeriods(extra_periods);
    const uniqueMealsPeriods = dedupPeriods(meals_periods);

    if (uniqueTariffIds.length === 0 && uniqueExtraPeriods.length === 0 && uniqueMealsPeriods.length === 0) {
      throw createHttpError(400, 'Selezionare almeno una voce da incassare');
    }

    const client = await db.getPool().connect();
    try {
      await client.query('BEGIN');

      const stuRes = await client.query('SELECT id FROM students WHERE id = $1', [student_id]);
      if (stuRes.rows.length === 0) {
        throw createHttpError(404, 'Studente non trovato');
      }

      const oneOffRes = await client.query(
        `SELECT t.price, t.valid_from, t.valid_to
         FROM afterschool_packages p
         JOIN afterschool_tariffs t ON p.id = t.package_id
         WHERE p.code = 'ONE_OFF'
         ORDER BY t.valid_from DESC`
      );
      const oneOffTariffs = oneOffRes.rows;
      const allMealTariffs = await mealTariffRepo.findAll();

      const pendingAllocations = [];

      // 1. Pacchetti selezionati
      for (const tid of uniqueTariffIds) {
        const tRes = await client.query(
          `SELECT id, student_id, year, month, amount_paid, is_paid
           FROM student_monthly_tariffs
           WHERE id = $1 AND student_id = $2`,
          [tid, student_id]
        );
        if (tRes.rows.length === 0) {
          throw createHttpError(404, `Pacchetto ${tid} non trovato per lo studente`);
        }
        const tRow = tRes.rows[0];
        if (tRow.is_paid) {
          throw createHttpError(400, `Pacchetto ${tid} già saldato`);
        }
        pendingAllocations.push({
          allocation_type: 'PACKAGE',
          tariff_id: tRow.id,
          ref_year: Number(tRow.year),
          ref_month: Number(tRow.month),
          amount: Number(tRow.amount_paid)
        });
      }

      // 2. Periodi giorni extra selezionati
      for (const ep of uniqueExtraPeriods) {
        const stats = await computePeriodAccruedAndAllocated(
          client, student_id, ep.year, ep.month, oneOffTariffs, allMealTariffs, 5.50
        );
        if (stats.extraResidual <= 0) {
          throw createHttpError(400, `Nessun residuo giorni extra da saldare per ${ep.month}/${ep.year}`);
        }
        pendingAllocations.push({
          allocation_type: 'EXTRA',
          tariff_id: null,
          ref_year: ep.year,
          ref_month: ep.month,
          amount: stats.extraResidual
        });
      }

      // 3. Periodi pasti selezionati
      for (const mp of uniqueMealsPeriods) {
        const stats = await computePeriodAccruedAndAllocated(
          client, student_id, mp.year, mp.month, oneOffTariffs, allMealTariffs, 5.50
        );
        if (stats.mealsResidual <= 0) {
          throw createHttpError(400, `Nessun residuo pasti da saldare per ${mp.month}/${mp.year}`);
        }
        pendingAllocations.push({
          allocation_type: 'MEALS',
          tariff_id: null,
          ref_year: mp.year,
          ref_month: mp.month,
          amount: stats.mealsResidual
        });
      }

      const totalAmount = Number(
        pendingAllocations.reduce((sum, a) => sum + Number(a.amount), 0).toFixed(2)
      );
      if (totalAmount <= 0) {
        throw createHttpError(400, 'Importo totale da incassare deve essere positivo');
      }

      // 4. Verifica created_by opzionale (evita FK error se il token usa un ID sintetico)
      let validCreatedBy = null;
      if (created_by && UUID_REGEX.test(created_by)) {
        const uRes = await client.query('SELECT id FROM users WHERE id = $1', [created_by]);
        if (uRes.rows.length > 0) {
          validCreatedBy = created_by;
        }
      }

      // 5. Inserisci movimento di cassa
      const payRes = await client.query(
        `INSERT INTO afterschool_payments (student_id, payment_date, payment_method, receipt_reference, total_amount, notes, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING *`,
        [student_id, payment_date, payment_method, cleanReceipt, totalAmount, notes || '', validCreatedBy]
      );
      const payment = payRes.rows[0];

      // 5. Inserisci allocazioni
      const insertedAllocations = [];
      for (const alloc of pendingAllocations) {
        const aRes = await client.query(
          `INSERT INTO afterschool_payment_allocations (payment_id, allocation_type, tariff_id, ref_year, ref_month, amount)
           VALUES ($1, $2, $3, $4, $5, $6)
           RETURNING *`,
          [payment.id, alloc.allocation_type, alloc.tariff_id, alloc.ref_year, alloc.ref_month, alloc.amount]
        );
        const aRow = aRes.rows[0];
        insertedAllocations.push({
          ...aRow,
          ref_year: Number(aRow.ref_year),
          ref_month: Number(aRow.ref_month),
          amount: Number(aRow.amount)
        });
      }

      // 6. Aggiorna is_paid e paid_at sui pacchetti collegati
      for (const tid of uniqueTariffIds) {
        await client.query(
          `UPDATE student_monthly_tariffs
           SET is_paid = true, paid_at = $1, updated_at = NOW()
           WHERE id = $2`,
          [payment_date, tid]
        );
      }

      // 7. Sincronizza student_monthly_settlements per EXTRA / MEALS
      const paidAtTs = new Date(`${payment_date}T12:00:00Z`);
      const periodsToSync = new Map();
      for (const alloc of pendingAllocations) {
        if (alloc.allocation_type === 'EXTRA' || alloc.allocation_type === 'MEALS') {
          const key = `${alloc.ref_year}|${alloc.ref_month}`;
          if (!periodsToSync.has(key)) {
            periodsToSync.set(key, { year: alloc.ref_year, month: alloc.ref_month, extra: false, meals: false });
          }
          if (alloc.allocation_type === 'EXTRA') periodsToSync.get(key).extra = true;
          if (alloc.allocation_type === 'MEALS') periodsToSync.get(key).meals = true;
        }
      }

      for (const pSync of periodsToSync.values()) {
        const exRes = await client.query(
          `SELECT id, extra_paid, extra_paid_at, meals_paid, meals_paid_at
           FROM student_monthly_settlements
           WHERE student_id = $1 AND year = $2 AND month = $3`,
          [student_id, pSync.year, pSync.month]
        );
        if (exRes.rows.length === 0) {
          await client.query(
            `INSERT INTO student_monthly_settlements
             (student_id, year, month, extra_paid, extra_paid_at, meals_paid, meals_paid_at, payment_method, notes)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
            [
              student_id,
              pSync.year,
              pSync.month,
              pSync.extra,
              pSync.extra ? paidAtTs : null,
              pSync.meals,
              pSync.meals ? paidAtTs : null,
              payment_method,
              notes || ''
            ]
          );
        } else {
          const cur = exRes.rows[0];
          await client.query(
            `UPDATE student_monthly_settlements
             SET extra_paid = $1, extra_paid_at = $2,
                 meals_paid = $3, meals_paid_at = $4,
                 payment_method = $5, updated_at = NOW()
             WHERE id = $6`,
            [
              pSync.extra ? true : cur.extra_paid,
              pSync.extra ? paidAtTs : cur.extra_paid_at,
              pSync.meals ? true : cur.meals_paid,
              pSync.meals ? paidAtTs : cur.meals_paid_at,
              payment_method,
              cur.id
            ]
          );
        }
      }

      await client.query('COMMIT');
      return {
        ...payment,
        payment_date: formatDateOnly(payment.payment_date),
        total_amount: Number(payment.total_amount),
        allocations: insertedAllocations
      };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  /**
   * Storno atomico di un movimento di cassa (DELETE /api/payments/movements/:paymentId)
   */
  async deletePaymentMovement(paymentId) {
    if (!paymentId || !UUID_REGEX.test(paymentId)) {
      throw createHttpError(400, 'ID movimento non valido');
    }
    const client = await db.getPool().connect();
    try {
      await client.query('BEGIN');

      const payRes = await client.query(
        'SELECT * FROM afterschool_payments WHERE id = $1',
        [paymentId]
      );
      if (payRes.rows.length === 0) {
        await client.query('ROLLBACK');
        return null;
      }
      const payment = payRes.rows[0];

      const allocRes = await client.query(
        'SELECT * FROM afterschool_payment_allocations WHERE payment_id = $1',
        [paymentId]
      );
      const allocations = allocRes.rows;

      // 1. Ripristina is_paid = false, paid_at = NULL sui pacchetti collegati
      for (const alloc of allocations) {
        if (alloc.allocation_type === 'PACKAGE' && alloc.tariff_id) {
          await client.query(
            `UPDATE student_monthly_tariffs
             SET is_paid = false, paid_at = NULL, updated_at = NOW()
             WHERE id = $1`,
            [alloc.tariff_id]
          );
        }
      }

      // 2. Elimina allocazioni e movimento
      await client.query('DELETE FROM afterschool_payment_allocations WHERE payment_id = $1', [paymentId]);
      await client.query('DELETE FROM afterschool_payments WHERE id = $1', [paymentId]);

      // 3. Riallinea student_monthly_settlements sui periodi EXTRA / MEALS toccati
      const periodsToCheck = new Map();
      for (const alloc of allocations) {
        if (alloc.allocation_type === 'EXTRA' || alloc.allocation_type === 'MEALS') {
          const key = `${alloc.ref_year}|${alloc.ref_month}`;
          if (!periodsToCheck.has(key)) {
            periodsToCheck.set(key, { year: Number(alloc.ref_year), month: Number(alloc.ref_month), extra: false, meals: false });
          }
          if (alloc.allocation_type === 'EXTRA') periodsToCheck.get(key).extra = true;
          if (alloc.allocation_type === 'MEALS') periodsToCheck.get(key).meals = true;
        }
      }

      if (periodsToCheck.size > 0) {
        const oneOffRes = await client.query(
          `SELECT t.price, t.valid_from, t.valid_to
           FROM afterschool_packages p
           JOIN afterschool_tariffs t ON p.id = t.package_id
           WHERE p.code = 'ONE_OFF'
           ORDER BY t.valid_from DESC`
        );
        const oneOffTariffs = oneOffRes.rows;
        const allMealTariffs = await mealTariffRepo.findAll();

        for (const pCheck of periodsToCheck.values()) {
          const stats = await computePeriodAccruedAndAllocated(
            client, payment.student_id, pCheck.year, pCheck.month, oneOffTariffs, allMealTariffs, 5.50
          );
          const exRes = await client.query(
            `SELECT id, extra_paid, extra_paid_at, meals_paid, meals_paid_at
             FROM student_monthly_settlements
             WHERE student_id = $1 AND year = $2 AND month = $3`,
            [payment.student_id, pCheck.year, pCheck.month]
          );
          if (exRes.rows.length > 0) {
            const cur = exRes.rows[0];
            const nextExtraPaid = pCheck.extra ? stats.extraResidual === 0 && stats.extraAccrued > 0 : cur.extra_paid;
            const nextMealsPaid = pCheck.meals ? stats.mealsResidual === 0 && stats.mealsAccrued > 0 : cur.meals_paid;
            await client.query(
              `UPDATE student_monthly_settlements
               SET extra_paid = $1,
                   extra_paid_at = $2,
                   meals_paid = $3,
                   meals_paid_at = $4,
                   updated_at = NOW()
               WHERE id = $5`,
              [
                nextExtraPaid,
                nextExtraPaid ? cur.extra_paid_at : null,
                nextMealsPaid,
                nextMealsPaid ? cur.meals_paid_at : null,
                cur.id
              ]
            );
          }
        }
      }

      await client.query('COMMIT');
      return {
        deleted: true,
        id: paymentId,
        reverted_allocations: allocations.length
      };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }
}

module.exports = new PaymentRepository();
