const projectRepository = require('../repositories/projectRepository');
const userRepository = require('../repositories/userRepository');
const { sendSuccess, sendError } = require('../utils/responseFormat');
const { sanitizeTeacherSensitiveData } = require('../middlewares/authMiddleware');

const ALLOWED_PAYMENT_METHODS = new Set(['CONTANTI', 'POS', 'BONIFICO']);
const ALLOWED_EXPENSE_CATEGORIES = new Set(['MATERIALI', 'ALTRO']);

function isValidDateString(val) {
  if (typeof val !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(val)) return false;
  const parsed = new Date(`${val}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === val;
}

/**
 * Controller per la gestione delle Commesse (projects) e assegnazione docenti
 */
class ProjectController {
  /**
   * GET /api/projects
   * Lista commesse
   */
  async listProjects(req, res) {
    try {
      const projects = await projectRepository.findAll();
      const sanitized = sanitizeTeacherSensitiveData(req, projects);
      return sendSuccess(res, 200, sanitized);
    } catch (error) {
      console.error('Errore in listProjects:', error);
      return sendError(res, 500, 'Errore nel recupero delle commesse.');
    }
  }

  /**
   * GET /api/projects/:id
   * Dettaglio commessa con docenti associati
   */
  async getProject(req, res) {
    try {
      const { id } = req.params;
      const project = await projectRepository.findById(id);
      if (!project) {
        return sendError(res, 404, 'Commessa non trovata.');
      }

      let teachers = await projectRepository.getTeachersByProject(id);
      teachers = sanitizeTeacherSensitiveData(req, teachers);
      const sanitizedProject = sanitizeTeacherSensitiveData(req, project);

      return sendSuccess(res, 200, {
        ...sanitizedProject,
        teachers
      });
    } catch (error) {
      console.error('Errore in getProject:', error);
      return sendError(res, 500, 'Errore nel recupero del dettaglio commessa.');
    }
  }

  /**
   * POST /api/projects
   * Creazione commessa/corso (ADMIN e OFFICE)
   */
  async createProject(req, res) {
    try {
      const { title, description, location, type, enrollment_fee, max_enrolled, actual_enrolled, start_date, end_date } = req.body;
      if (!title || !title.trim()) {
        return sendError(res, 400, 'Il titolo del corso/commessa è obbligatorio.');
      }

      const created = await projectRepository.create({
        title,
        description,
        location,
        type,
        enrollment_fee,
        max_enrolled,
        actual_enrolled,
        start_date,
        end_date
      });
      return sendSuccess(res, 201, created);
    } catch (error) {
      console.error('Errore in createProject:', error);
      return sendError(res, 500, 'Errore nella creazione della commessa.');
    }
  }

  /**
   * PUT /api/projects/:id
   * Modifica commessa/corso (ADMIN e OFFICE)
   */
  async updateProject(req, res) {
    try {
      const { id } = req.params;
      const { title, description, location, type, enrollment_fee, max_enrolled, actual_enrolled, start_date, end_date } = req.body;

      const updated = await projectRepository.update(id, {
        title,
        description,
        location,
        type,
        enrollment_fee,
        max_enrolled,
        actual_enrolled,
        start_date,
        end_date
      });
      if (!updated) {
        return sendError(res, 404, 'Commessa non trovata.');
      }

      return sendSuccess(res, 200, updated);
    } catch (error) {
      console.error('Errore in updateProject:', error);
      return sendError(res, 500, 'Errore nell\'aggiornamento della commessa.');
    }
  }

  /**
   * DELETE /api/projects/:id
   * Eliminazione commessa (solo ADMIN)
   */
  async deleteProject(req, res) {
    try {
      const userGroups = req.user.groups || [];
      if (!userGroups.includes('ADMIN')) {
        return sendError(res, 403, 'Solo gli amministratori possono eliminare commesse.');
      }

      const { id } = req.params;
      const deleted = await projectRepository.delete(id);
      if (!deleted) {
        return sendError(res, 404, 'Commessa non trovata.');
      }

      return sendSuccess(res, 200, { message: 'Commessa eliminata con successo.' });
    } catch (error) {
      console.error('Errore in deleteProject:', error);
      return sendError(res, 500, 'Errore nell\'eliminazione della commessa.');
    }
  }

  /**
   * POST /api/projects/:id/teachers
   * Assegna docente a commessa con tariffa e ore (ADMIN e OFFICE)
   */
  async assignTeacher(req, res) {
    try {
      const { id } = req.params;
      const { user_id, hourly_rate, assigned_hours } = req.body;

      if (!user_id) {
        return sendError(res, 400, 'user_id obbligatorio per l\'assegnazione.');
      }

      const user = await userRepository.findById(user_id);
      if (!user) {
        return sendError(res, 404, 'Docente/Utente non trovato.');
      }

      const assignment = await projectRepository.assignTeacher(
        id,
        user_id,
        hourly_rate !== undefined ? hourly_rate : null,
        assigned_hours !== undefined ? assigned_hours : null
      );

      return sendSuccess(res, 200, assignment);
    } catch (error) {
      console.error('Errore in assignTeacher:', error);
      return sendError(res, 500, 'Errore nell\'assegnazione del docente alla commessa.');
    }
  }

  /**
   * DELETE /api/projects/:id/teachers/:userId
   * Rimuove associazione docente (ADMIN e OFFICE)
   */
  async removeTeacher(req, res) {
    try {
      const { id, userId } = req.params;
      const removed = await projectRepository.removeTeacher(id, userId);
      if (!removed) {
        return sendError(res, 404, 'Associazione non trovata.');
      }

      return sendSuccess(res, 200, { message: 'Docente rimosso dalla commessa con successo.' });
    } catch (error) {
      console.error('Errore in removeTeacher:', error);
      return sendError(res, 500, 'Errore nella rimozione del docente dalla commessa.');
    }
  }

  /**
   * PATCH /api/projects/:id/close
   * Chiusura o riapertura manuale corso (ADMIN e OFFICE)
   */
  async closeProject(req, res) {
    try {
      const { id } = req.params;
      const { is_manually_closed, closed_at } = req.body || {};

      if (typeof is_manually_closed !== 'boolean') {
        return sendError(res, 400, 'is_manually_closed deve essere un booleano.');
      }

      let resolvedClosedAt = null;
      if (is_manually_closed) {
        if (closed_at !== undefined && closed_at !== null && closed_at !== '') {
          if (!isValidDateString(closed_at)) {
            return sendError(res, 400, 'closed_at deve essere nel formato YYYY-MM-DD.');
          }
          resolvedClosedAt = closed_at;
        } else {
          resolvedClosedAt = new Date().toISOString().slice(0, 10);
        }
      }

      const updated = await projectRepository.setManualClosure(id, {
        is_manually_closed,
        closed_at: resolvedClosedAt
      });
      if (!updated) {
        return sendError(res, 404, 'Commessa non trovata.');
      }

      return sendSuccess(res, 200, updated);
    } catch (error) {
      console.error('Errore in closeProject:', error);
      return sendError(res, 500, 'Errore nell\'aggiornamento dello stato di chiusura.');
    }
  }

  /**
   * GET /api/projects/:id/expenses
   */
  async listExpenses(req, res) {
    try {
      const { id } = req.params;
      const project = await projectRepository.findById(id);
      if (!project) {
        return sendError(res, 404, 'Commessa non trovata.');
      }
      const expenses = await projectRepository.getExpenses(id);
      return sendSuccess(res, 200, expenses);
    } catch (error) {
      console.error('Errore in listExpenses:', error);
      return sendError(res, 500, 'Errore nel recupero delle spese del corso.');
    }
  }

  /**
   * POST /api/projects/:id/expenses
   */
  async createExpense(req, res) {
    try {
      const { id } = req.params;
      const project = await projectRepository.findById(id);
      if (!project) {
        return sendError(res, 404, 'Commessa non trovata.');
      }

      const {
        expense_date,
        category = 'MATERIALI',
        amount,
        description = '',
        receipt_reference = null
      } = req.body || {};

      if (!isValidDateString(expense_date)) {
        return sendError(res, 400, 'expense_date obbligatoria nel formato YYYY-MM-DD.');
      }

      const normalizedCategory = String(category || 'MATERIALI').trim().toUpperCase();
      if (!ALLOWED_EXPENSE_CATEGORIES.has(normalizedCategory)) {
        return sendError(res, 400, 'Categoria spesa non valida (consentite: MATERIALI, ALTRO).');
      }

      const parsedAmount = Number(amount);
      if (amount === undefined || amount === null || amount === '' || !Number.isFinite(parsedAmount) || parsedAmount < 0) {
        return sendError(res, 400, 'Importo spesa non valido (deve essere >= 0).');
      }

      const normalizedReceipt = receipt_reference !== undefined && receipt_reference !== null
        ? String(receipt_reference).trim()
        : null;
      if (normalizedReceipt && normalizedReceipt.length > 120) {
        return sendError(res, 400, 'receipt_reference non può superare 120 caratteri.');
      }

      const created = await projectRepository.createExpense(id, {
        expense_date,
        category: normalizedCategory,
        amount: parsedAmount,
        description,
        receipt_reference: normalizedReceipt || null,
        created_by: req.user?.id || null
      });
      return sendSuccess(res, 201, created);
    } catch (error) {
      console.error('Errore in createExpense:', error);
      return sendError(res, 500, 'Errore nella registrazione della spesa del corso.');
    }
  }

  /**
   * DELETE /api/projects/:id/expenses/:expenseId
   */
  async deleteExpense(req, res) {
    try {
      const { id, expenseId } = req.params;
      const deleted = await projectRepository.deleteExpense(id, expenseId);
      if (!deleted) {
        return sendError(res, 404, 'Spesa non trovata.');
      }
      return sendSuccess(res, 200, { message: 'Spesa eliminata con successo.' });
    } catch (error) {
      console.error('Errore in deleteExpense:', error);
      return sendError(res, 500, 'Errore nell\'eliminazione della spesa.');
    }
  }

  /**
   * GET /api/projects/:id/teacher-payments
   */
  async listTeacherPayments(req, res) {
    try {
      const { id } = req.params;
      const project = await projectRepository.findById(id);
      if (!project) {
        return sendError(res, 404, 'Commessa non trovata.');
      }
      const payments = await projectRepository.getTeacherPayments(id);
      return sendSuccess(res, 200, payments);
    } catch (error) {
      console.error('Errore in listTeacherPayments:', error);
      return sendError(res, 500, 'Errore nel recupero dei pagamenti docenti.');
    }
  }

  /**
   * POST /api/projects/:id/teacher-payments
   */
  async createTeacherPayment(req, res) {
    try {
      const { id } = req.params;
      const project = await projectRepository.findById(id);
      if (!project) {
        return sendError(res, 404, 'Commessa non trovata.');
      }

      const {
        user_id,
        payment_date,
        amount,
        payment_method,
        receipt_reference = null,
        notes = ''
      } = req.body || {};

      if (!user_id) {
        return sendError(res, 400, 'user_id obbligatorio.');
      }
      const user = await userRepository.findById(user_id);
      if (!user) {
        return sendError(res, 404, 'Docente/Utente non trovato.');
      }

      if (!isValidDateString(payment_date)) {
        return sendError(res, 400, 'payment_date obbligatoria nel formato YYYY-MM-DD.');
      }

      const parsedAmount = Number(amount);
      if (amount === undefined || amount === null || amount === '' || !Number.isFinite(parsedAmount) || parsedAmount < 0) {
        return sendError(res, 400, 'Importo pagamento non valido (deve essere >= 0).');
      }

      const normalizedMethod = String(payment_method || '').trim().toUpperCase();
      if (!ALLOWED_PAYMENT_METHODS.has(normalizedMethod)) {
        return sendError(res, 400, 'payment_method non valido (consentiti: CONTANTI, POS, BONIFICO).');
      }

      const normalizedReceipt = receipt_reference !== undefined && receipt_reference !== null
        ? String(receipt_reference).trim()
        : null;
      if (normalizedReceipt && normalizedReceipt.length > 120) {
        return sendError(res, 400, 'receipt_reference non può superare 120 caratteri.');
      }

      const created = await projectRepository.createTeacherPayment(id, {
        user_id,
        payment_date,
        amount: parsedAmount,
        payment_method: normalizedMethod,
        receipt_reference: normalizedReceipt || null,
        notes,
        created_by: req.user?.id || null
      });
      return sendSuccess(res, 201, created);
    } catch (error) {
      console.error('Errore in createTeacherPayment:', error);
      return sendError(res, 500, 'Errore nella registrazione del pagamento docente.');
    }
  }

  /**
   * DELETE /api/projects/:id/teacher-payments/:paymentId
   */
  async deleteTeacherPayment(req, res) {
    try {
      const { id, paymentId } = req.params;
      const deleted = await projectRepository.deleteTeacherPayment(id, paymentId);
      if (!deleted) {
        return sendError(res, 404, 'Pagamento docente non trovato.');
      }
      return sendSuccess(res, 200, { message: 'Pagamento docente eliminato con successo.' });
    } catch (error) {
      console.error('Errore in deleteTeacherPayment:', error);
      return sendError(res, 500, 'Errore nell\'eliminazione del pagamento docente.');
    }
  }

  /**
   * GET /api/projects/:id/balance
   * Bilancio economico corso (margine/entrate visibili solo ad ADMIN; spese e pagamenti docenti anche a OFFICE)
   */
  async getBalance(req, res) {
    try {
      const { id } = req.params;
      const balance = await projectRepository.getCourseBalance(id);
      if (!balance) {
        return sendError(res, 404, 'Commessa non trovata.');
      }

      const userGroups = req.user?.groups || [];
      if (!userGroups.includes('ADMIN')) {
        return sendSuccess(res, 200, {
          project: balance.project,
          expenses_total: balance.expenses_total,
          teacher_payments_total: balance.teacher_payments_total,
          total_expenses: balance.total_expenses,
          agreed_teacher_cost: balance.agreed_teacher_cost,
          expenses: balance.expenses,
          teacher_payments: balance.teacher_payments
        });
      }

      return sendSuccess(res, 200, balance);
    } catch (error) {
      console.error('Errore in getBalance:', error);
      return sendError(res, 500, 'Errore nel calcolo del bilancio del corso.');
    }
  }
}

module.exports = new ProjectController();
