const paymentRepo = require('../repositories/paymentRepository');
const auditRepository = require('../repositories/auditRepository');
const { sendSuccess, sendError } = require('../utils/responseFormat');

class PaymentController {
  /**
   * GET /api/payments/monthly?year=YYYY&month=MM
   * Prospetto mensile studenti con tariffe, copertura, presenze, extra e pasti
   */
  async getMonthlyBilling(req, res, next) {
    try {
      const { year, month } = req.query;
      if (!year || !month) {
        return sendError(res, 400, 'Parametri year e month obbligatori');
      }

      const y = parseInt(year, 10);
      const m = parseInt(month, 10);
      if (isNaN(y) || isNaN(m) || m < 1 || m > 12) {
        return sendError(res, 400, 'Valori year o month non validi');
      }

      const billing = await paymentRepo.getMonthlyStudentBilling(y, m);
      return sendSuccess(res, 200, billing);
    } catch (error) {
      next(error);
    }
  }

  /**
   * POST /api/payments/assign-tariff
   * Assegna un pacchetto a uno studente per il mese/anno
   */
  async assignTariff(req, res, next) {
    try {
      const { student_id, year, month, package_id, notes } = req.body;

      if (!student_id || !year || !month || !package_id) {
        return sendError(res, 400, 'Parametri obbligatori mancanti (student_id, year, month, package_id)');
      }

      const assigned = await paymentRepo.assignTariffToStudent({
        student_id,
        year,
        month,
        package_id,
        notes
      });

      await auditRepository.logAction({
        req,
        entityType: 'PAYMENT',
        entityId: assigned?.id || null,
        action: 'ASSIGN_TARIFF',
        summary: `Assegnato pacchetto ${package_id} allo studente ${student_id} (${month}/${year})`,
        details: { student_id, year, month, package_id }
      });

      return sendSuccess(res, 201, assigned);
    } catch (error) {
      next(error);
    }
  }

  /**
   * PUT /api/payments/tariffs/:assignmentId
   * Aggiorna le note di un pacchetto assegnato
   */
  async updateTariff(req, res, next) {
    try {
      const { assignmentId } = req.params;
      const updated = await paymentRepo.updateStudentTariff(assignmentId, req.body);
      if (!updated) {
        return sendError(res, 404, 'Assegnazione non trovata');
      }
      return sendSuccess(res, 200, updated);
    } catch (error) {
      next(error);
    }
  }

  /**
   * DELETE /api/payments/tariffs/:assignmentId
   * Rimuove un pacchetto assegnato
   */
  async removeTariff(req, res, next) {
    try {
      const { assignmentId } = req.params;
      const removed = await paymentRepo.removeStudentTariff(assignmentId);
      if (!removed) {
        return sendError(res, 404, 'Assegnazione non trovata');
      }

      await auditRepository.logAction({
        req,
        entityType: 'PAYMENT',
        entityId: assignmentId,
        action: 'REMOVE_TARIFF',
        summary: `Rimossa assegnazione pacchetto ${assignmentId}`,
        details: { assignment_id: assignmentId }
      });

      return sendSuccess(res, 200, removed);
    } catch (error) {
      next(error);
    }
  }

  /**
   * POST /api/payments/settle
   * Salda extra e/o pasti a fine mese
   */
  async settleMonthly(req, res, next) {
    try {
      const {
        student_id,
        year,
        month,
        settle_extra,
        settle_meals,
        payment_method,
        payment_date,
        receipt_reference,
        notes
      } = req.body;

      if (!student_id || !year || !month) {
        return sendError(res, 400, 'Parametri student_id, year e month obbligatori');
      }

      const result = await paymentRepo.settleMonthlyExtrasAndMeals({
        student_id,
        year,
        month,
        settle_extra: !!settle_extra,
        settle_meals: !!settle_meals,
        payment_method: payment_method || null,
        payment_date: payment_date || null,
        receipt_reference: receipt_reference || null,
        notes,
        created_by: req.user?.id || null
      });

      return sendSuccess(res, 200, result);
    } catch (error) {
      next(error);
    }
  }

  /**
   * POST /api/payments/collect
   * Registra un incasso di cassa per pacchetti, extra e/o pasti
   */
  async collectPayment(req, res, next) {
    try {
      const {
        student_id,
        payment_date,
        payment_method,
        receipt_reference,
        notes,
        tariff_ids,
        extra_periods,
        meals_periods
      } = req.body;

      const result = await paymentRepo.collectPayment({
        student_id,
        payment_date,
        payment_method,
        receipt_reference,
        notes,
        tariff_ids,
        extra_periods,
        meals_periods,
        created_by: req.user?.id || null
      });

      await auditRepository.logAction({
        req,
        entityType: 'PAYMENT',
        entityId: result?.id || null,
        action: 'CREATE',
        summary: `Registrato incasso studente ${student_id} (${payment_method || 'N/D'})`,
        details: {
          student_id,
          payment_date: payment_date || null,
          payment_method: payment_method || null,
          amount: result?.total_amount ?? result?.amount ?? null,
          tariff_ids: tariff_ids || [],
          extra_periods: extra_periods || [],
          meals_periods: meals_periods || []
        }
      });

      return sendSuccess(res, 201, result);
    } catch (error) {
      next(error);
    }
  }

  /**
   * DELETE /api/payments/movements/:paymentId
   * Storno atomico di un movimento di cassa
   */
  async deleteMovement(req, res, next) {
    try {
      const { paymentId } = req.params;
      const result = await paymentRepo.deletePaymentMovement(paymentId);
      if (!result) {
        return sendError(res, 404, 'Movimento di cassa non trovato');
      }

      await auditRepository.logAction({
        req,
        entityType: 'PAYMENT',
        entityId: paymentId,
        action: 'DELETE',
        summary: `Stornato movimento di cassa ${paymentId}`,
        details: { payment_id: paymentId }
      });

      return sendSuccess(res, 200, result);
    } catch (error) {
      next(error);
    }
  }
}

module.exports = new PaymentController();
