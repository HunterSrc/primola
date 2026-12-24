const db = require('../config/database');

function formatDateOnly(val) {
  if (!val) return null;
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) {
      return trimmed.slice(0, 10);
    }
    const parsed = new Date(trimmed);
    if (!isNaN(parsed.getTime())) {
      const y = parsed.getFullYear();
      const m = String(parsed.getMonth() + 1).padStart(2, '0');
      const d = String(parsed.getDate()).padStart(2, '0');
      return `${y}-${m}-${d}`;
    }
    return null;
  }
  if (val instanceof Date && !isNaN(val.getTime())) {
    const y = val.getFullYear();
    const m = String(val.getMonth() + 1).padStart(2, '0');
    const d = String(val.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  return null;
}

function normalizeProjectDates(row) {
  if (!row) return row;
  const startDate = formatDateOnly(row.start_date);
  const endDate = formatDateOnly(row.end_date);
  const closedAt = formatDateOnly(row.closed_at);
  const isManuallyClosed = Boolean(row.is_manually_closed);
  const todayStr = new Date().toISOString().slice(0, 10);
  const isConcluded = isManuallyClosed || (Boolean(endDate) && endDate < todayStr);
  const effectiveEndDate = isManuallyClosed ? (closedAt || endDate) : endDate;

  return {
    ...row,
    start_date: startDate,
    end_date: endDate,
    is_manually_closed: isManuallyClosed,
    closed_at: closedAt,
    is_concluded: isConcluded,
    effective_end_date: effectiveEndDate
  };
}

class ProjectRepository {
  /**
   * Lista tutte le commesse con conteggio docenti assegnati e totali ore
   */
  async findAll() {
    const query = `
      SELECT p.id, p.title, p.type, p.enrollment_fee, p.max_enrolled, p.actual_enrolled, p.start_date, p.end_date,
             p.description, p.location, p.is_manually_closed, p.closed_at, p.created_at, p.updated_at,
             COUNT(DISTINCT pt.user_id)::int AS teachers_count,
             COALESCE(
               json_agg(
                 json_build_object(
                   'user_id', u.id,
                   'first_name', COALESCE(u.first_name, u.nome),
                   'last_name', COALESCE(u.last_name, u.cognome)
                 )
               ) FILTER (WHERE u.id IS NOT NULL),
               '[]'
             ) AS teachers,
             COALESCE(SUM(pt.assigned_hours), 0)::numeric AS total_assigned_hours,
             COALESCE(SUM(pt.assigned_hours * pt.hourly_rate), 0)::numeric AS total_cost
      FROM projects p
      LEFT JOIN project_teachers pt ON p.id = pt.project_id
      LEFT JOIN users u ON pt.user_id = u.id
      GROUP BY p.id, p.title, p.type, p.enrollment_fee, p.max_enrolled, p.actual_enrolled, p.start_date, p.end_date, p.description, p.location, p.is_manually_closed, p.closed_at, p.created_at, p.updated_at
      ORDER BY p.title ASC
    `;
    const [result, countsRes] = await Promise.all([
      db.query(query),
      db.query(`SELECT project_id, COUNT(*)::int AS cnt FROM course_enrollments GROUP BY project_id`)
    ]);
    const countsMap = new Map(countsRes.rows.map(r => [r.project_id, Number(r.cnt || 0)]));
    return result.rows.map(row => normalizeProjectDates({
      ...row,
      actual_enrolled: countsMap.has(row.id) ? countsMap.get(row.id) : 0
    }));
  }

  /**
   * Cerca una commessa per ID
   */
  async findById(id) {
    const query = `
      SELECT p.id, p.title, p.type, p.enrollment_fee, p.max_enrolled, p.actual_enrolled, p.start_date, p.end_date,
             p.description, p.location, p.is_manually_closed, p.closed_at, p.created_at, p.updated_at
      FROM projects p
      WHERE p.id = $1
    `;
    const result = await db.query(query, [id]);
    if (result.rows.length === 0) return null;
    const countRes = await db.query(
      `SELECT COUNT(*)::int AS cnt FROM course_enrollments WHERE project_id = $1`,
      [id]
    );
    return normalizeProjectDates({
      ...result.rows[0],
      actual_enrolled: Number(countRes.rows[0]?.cnt || 0)
    });
  }

  /**
   * Crea una nuova commessa/corso
   */
  async create({ title, description, location, type = 'CORSO', enrollment_fee = 0, max_enrolled = 0, actual_enrolled = 0, start_date = null, end_date = null }) {
    const query = `
      INSERT INTO projects (title, description, location, type, enrollment_fee, max_enrolled, actual_enrolled, start_date, end_date)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
      RETURNING id, title, description, location, type, enrollment_fee, max_enrolled, actual_enrolled, start_date, end_date, is_manually_closed, closed_at, created_at, updated_at
    `;
    const result = await db.query(query, [
      title.trim(),
      description || null,
      location || null,
      (type || 'CORSO').toUpperCase().trim(),
      enrollment_fee !== undefined && enrollment_fee !== null ? Number(enrollment_fee) : 0,
      max_enrolled !== undefined && max_enrolled !== null ? Number(max_enrolled) : 0,
      actual_enrolled !== undefined && actual_enrolled !== null ? Number(actual_enrolled) : 0,
      start_date || null,
      end_date || null
    ]);
    return normalizeProjectDates(result.rows[0]);
  }

  /**
   * Aggiorna una commessa/corso esistente
   */
  async update(id, { title, description, location, type, enrollment_fee, max_enrolled, actual_enrolled, start_date, end_date }) {
    const updates = [];
    const params = [];
    let idx = 1;

    if (title !== undefined) {
      updates.push(`title = $${idx++}`);
      params.push(title.trim());
    }
    if (description !== undefined) {
      updates.push(`description = $${idx++}`);
      params.push(description);
    }
    if (location !== undefined) {
      updates.push(`location = $${idx++}`);
      params.push(location);
    }
    if (type !== undefined) {
      updates.push(`type = $${idx++}`);
      params.push((type || 'CORSO').toUpperCase().trim());
    }
    if (enrollment_fee !== undefined) {
      updates.push(`enrollment_fee = $${idx++}`);
      params.push(enrollment_fee !== null ? Number(enrollment_fee) : 0);
    }
    if (max_enrolled !== undefined) {
      updates.push(`max_enrolled = $${idx++}`);
      params.push(max_enrolled !== null ? Number(max_enrolled) : 0);
    }
    if (actual_enrolled !== undefined) {
      updates.push(`actual_enrolled = $${idx++}`);
      params.push(actual_enrolled !== null ? Number(actual_enrolled) : 0);
    }
    if (start_date !== undefined) {
      updates.push(`start_date = $${idx++}`);
      params.push(start_date || null);
    }
    if (end_date !== undefined) {
      updates.push(`end_date = $${idx++}`);
      params.push(end_date || null);
    }

    if (updates.length === 0) return await this.findById(id);

    params.push(id);
    const query = `
      UPDATE projects
      SET ${updates.join(', ')}, updated_at = NOW()
      WHERE id = $${idx}
      RETURNING id, title, description, location, type, enrollment_fee, max_enrolled, actual_enrolled, start_date, end_date, is_manually_closed, closed_at, created_at, updated_at
    `;
    const result = await db.query(query, params);
    return result.rows.length > 0 ? normalizeProjectDates(result.rows[0]) : null;
  }

  /**
   * Elimina una commessa
   */
  async delete(id) {
    const result = await db.query('DELETE FROM projects WHERE id = $1 RETURNING id', [id]);
    return result.rowCount > 0;
  }

  /**
   * Docenti assegnati a una commessa
   */
  async getTeachersByProject(projectId) {
    const query = `
      SELECT pt.project_id, pt.user_id, pt.hourly_rate, pt.assigned_hours,
             u.email,
             COALESCE(u.first_name, u.nome) AS first_name,
             COALESCE(u.last_name, u.cognome) AS last_name,
             u.phone
      FROM project_teachers pt
      JOIN users u ON pt.user_id = u.id
      WHERE pt.project_id = $1
      ORDER BY COALESCE(u.last_name, u.cognome) ASC, COALESCE(u.first_name, u.nome) ASC
    `;
    const result = await db.query(query, [projectId]);
    return result.rows;
  }

  /**
   * Commesse assegnate a un determinato utente/docente
   */
  async getProjectsByUser(userId) {
    const query = `
      SELECT pt.project_id, pt.user_id, pt.hourly_rate, pt.assigned_hours,
             p.title, p.description, p.location
      FROM project_teachers pt
      JOIN projects p ON pt.project_id = p.id
      WHERE pt.user_id = $1
      ORDER BY p.title ASC
    `;
    const result = await db.query(query, [userId]);
    return result.rows;
  }

  /**
   * Assegna o aggiorna docente su una commessa
   */
  async assignTeacher(projectId, userId, hourlyRate = null, assignedHours = null) {
    const query = `
      INSERT INTO project_teachers (project_id, user_id, hourly_rate, assigned_hours)
      VALUES ($1, $2, $3, $4)
      ON CONFLICT (project_id, user_id) 
      DO UPDATE SET 
        hourly_rate = EXCLUDED.hourly_rate,
        assigned_hours = EXCLUDED.assigned_hours,
        updated_at = NOW()
      RETURNING project_id, user_id, hourly_rate, assigned_hours, updated_at
    `;
    const result = await db.query(query, [
      projectId,
      userId,
      hourlyRate !== null && hourlyRate !== undefined ? Number(hourlyRate) : null,
      assignedHours !== null && assignedHours !== undefined ? Number(assignedHours) : null
    ]);
    return result.rows[0];
  }

  /**
   * Rimuove associazione docente da commessa
   */
  async removeTeacher(projectId, userId) {
    const query = 'DELETE FROM project_teachers WHERE project_id = $1 AND user_id = $2 RETURNING project_id';
    const result = await db.query(query, [projectId, userId]);
    return result.rowCount > 0;
  }

  /**
   * Genera dati per report commesse aggregate
   */
  async getProjectsReportData() {
    const query = `
      SELECT p.id AS project_id, p.title, p.location,
             pt.user_id,
             COALESCE(u.first_name, u.nome) AS first_name,
             COALESCE(u.last_name, u.cognome) AS last_name,
             u.email,
             pt.hourly_rate,
             pt.assigned_hours,
             (COALESCE(pt.hourly_rate, 0) * COALESCE(pt.assigned_hours, 0)) AS total_cost
      FROM projects p
      LEFT JOIN project_teachers pt ON p.id = pt.project_id
      LEFT JOIN users u ON pt.user_id = u.id
      ORDER BY p.title ASC, COALESCE(u.last_name, u.cognome) ASC
    `;
    const result = await db.query(query);
    return result.rows;
  }

  /**
   * Chiusura o riapertura manuale di un corso/commessa
   */
  async setManualClosure(id, { is_manually_closed, closed_at = null }) {
    const query = `
      UPDATE projects
      SET is_manually_closed = $1,
          closed_at = $2,
          updated_at = NOW()
      WHERE id = $3
      RETURNING id, title, description, location, type, enrollment_fee, max_enrolled, actual_enrolled,
                start_date, end_date, is_manually_closed, closed_at, created_at, updated_at
    `;
    const result = await db.query(query, [Boolean(is_manually_closed), closed_at, id]);
    return result.rows.length > 0 ? normalizeProjectDates(result.rows[0]) : null;
  }

  /**
   * Lista spese di un corso
   */
  async getExpenses(projectId) {
    const res = await db.query(
      `SELECT id, project_id, expense_date, category, amount, description, receipt_reference, created_by, created_at, updated_at
       FROM course_expenses
       WHERE project_id = $1
       ORDER BY expense_date DESC, created_at DESC`,
      [projectId]
    );
    return res.rows.map((r) => ({
      ...r,
      expense_date: formatDateOnly(r.expense_date),
      amount: Number(Number(r.amount || 0).toFixed(2)),
      receipt_reference: r.receipt_reference || null
    }));
  }

  /**
   * Crea una spesa per un corso
   */
  async createExpense(projectId, { expense_date, category = 'MATERIALI', amount, description = '', receipt_reference = null, created_by = null }) {
    let validCreatedBy = null;
    if (created_by) {
      const userRes = await db.query('SELECT id FROM users WHERE id = $1', [created_by]);
      if (userRes.rows.length > 0) validCreatedBy = created_by;
    }
    const res = await db.query(
      `INSERT INTO course_expenses (project_id, expense_date, category, amount, description, receipt_reference, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id, project_id, expense_date, category, amount, description, receipt_reference, created_by, created_at, updated_at`,
      [
        projectId,
        expense_date,
        category,
        Number(Number(amount).toFixed(2)),
        description || '',
        receipt_reference || null,
        validCreatedBy
      ]
    );
    const row = res.rows[0];
    return {
      ...row,
      expense_date: formatDateOnly(row.expense_date),
      amount: Number(Number(row.amount || 0).toFixed(2)),
      receipt_reference: row.receipt_reference || null
    };
  }

  /**
   * Elimina una spesa di un corso
   */
  async deleteExpense(projectId, expenseId) {
    const res = await db.query(
      'DELETE FROM course_expenses WHERE id = $1 AND project_id = $2 RETURNING id',
      [expenseId, projectId]
    );
    return res.rowCount > 0;
  }

  /**
   * Lista pagamenti docenti di un corso
   */
  async getTeacherPayments(projectId) {
    const res = await db.query(
      `SELECT ctp.id, ctp.project_id, ctp.user_id, ctp.payment_date, ctp.amount,
              ctp.payment_method, ctp.receipt_reference, ctp.notes, ctp.created_by,
              ctp.created_at, ctp.updated_at,
              COALESCE(u.first_name, u.nome) AS first_name,
              COALESCE(u.last_name, u.cognome) AS last_name
       FROM course_teacher_payments ctp
       JOIN users u ON ctp.user_id = u.id
       WHERE ctp.project_id = $1
       ORDER BY ctp.payment_date DESC, ctp.created_at DESC`,
      [projectId]
    );
    return res.rows.map((r) => ({
      ...r,
      payment_date: formatDateOnly(r.payment_date),
      amount: Number(Number(r.amount || 0).toFixed(2)),
      receipt_reference: r.receipt_reference || null,
      teacher_name: `${r.first_name || ''} ${r.last_name || ''}`.trim()
    }));
  }

  /**
   * Registra un pagamento effettivo a un docente di un corso
   */
  async createTeacherPayment(projectId, { user_id, payment_date, amount, payment_method, receipt_reference = null, notes = '', created_by = null }) {
    let validCreatedBy = null;
    if (created_by) {
      const userRes = await db.query('SELECT id FROM users WHERE id = $1', [created_by]);
      if (userRes.rows.length > 0) validCreatedBy = created_by;
    }
    const res = await db.query(
      `INSERT INTO course_teacher_payments (project_id, user_id, payment_date, amount, payment_method, receipt_reference, notes, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING id, project_id, user_id, payment_date, amount, payment_method, receipt_reference, notes, created_by, created_at, updated_at`,
      [
        projectId,
        user_id,
        payment_date,
        Number(Number(amount).toFixed(2)),
        payment_method,
        receipt_reference || null,
        notes || '',
        validCreatedBy
      ]
    );
    const row = res.rows[0];
    return {
      ...row,
      payment_date: formatDateOnly(row.payment_date),
      amount: Number(Number(row.amount || 0).toFixed(2)),
      receipt_reference: row.receipt_reference || null
    };
  }

  /**
   * Elimina un pagamento docente di un corso
   */
  async deleteTeacherPayment(projectId, paymentId) {
    const res = await db.query(
      'DELETE FROM course_teacher_payments WHERE id = $1 AND project_id = $2 RETURNING id',
      [paymentId, projectId]
    );
    return res.rowCount > 0;
  }

  /**
   * Calcola il bilancio economico completo di un singolo corso
   */
  async getCourseBalance(projectId) {
    const project = await this.findById(projectId);
    if (!project) return null;

    const [enrollRes, instRes, expList, tpList, ptRes] = await Promise.all([
      db.query(
        `SELECT COALESCE(SUM(total_amount), 0)::numeric AS expected_revenues
         FROM course_enrollments
         WHERE project_id = $1`,
        [projectId]
      ),
      db.query(
        `SELECT
           COALESCE(SUM(CASE WHEN ci.status = 'PAID' THEN ci.amount ELSE 0 END), 0)::numeric AS paid_revenues,
           COALESCE(SUM(CASE WHEN ci.status = 'PENDING' THEN ci.amount ELSE 0 END), 0)::numeric AS pending_revenues
         FROM course_installments ci
         JOIN course_enrollments ce ON ce.id = ci.enrollment_id
         WHERE ce.project_id = $1`,
        [projectId]
      ),
      this.getExpenses(projectId),
      this.getTeacherPayments(projectId),
      db.query(
        `SELECT COALESCE(SUM(COALESCE(hourly_rate, 0) * COALESCE(assigned_hours, 0)), 0)::numeric AS agreed_teacher_cost
         FROM project_teachers
         WHERE project_id = $1`,
        [projectId]
      )
    ]);

    const expectedRevenues = Number(Number(enrollRes.rows[0]?.expected_revenues || 0).toFixed(2));
    const paidRevenues = Number(Number(instRes.rows[0]?.paid_revenues || 0).toFixed(2));
    const pendingRevenues = Number(Number(instRes.rows[0]?.pending_revenues || 0).toFixed(2));
    const expensesTotal = Number(expList.reduce((acc, e) => acc + e.amount, 0).toFixed(2));
    const teacherPaymentsTotal = Number(tpList.reduce((acc, t) => acc + t.amount, 0).toFixed(2));
    const totalExpenses = Number((expensesTotal + teacherPaymentsTotal).toFixed(2));
    const agreedTeacherCost = Number(Number(ptRes.rows[0]?.agreed_teacher_cost || 0).toFixed(2));
    const finalBalance = Number((paidRevenues - totalExpenses).toFixed(2));

    return {
      project,
      expected_revenues: expectedRevenues,
      paid_revenues: paidRevenues,
      pending_revenues: pendingRevenues,
      expenses_total: expensesTotal,
      teacher_payments_total: teacherPaymentsTotal,
      total_expenses: totalExpenses,
      agreed_teacher_cost: agreedTeacherCost,
      final_balance: finalBalance,
      expenses: expList,
      teacher_payments: tpList
    };
  }
}

module.exports = new ProjectRepository();
