const boardRepository = require('../repositories/boardRepository');
const { sendSuccess, sendError } = require('../utils/responseFormat');

const isUserPrivileged = (req) => {
  const groups = (req.user && req.user.groups) || [];
  return groups.includes('ADMIN') || groups.includes('OFFICE');
};

class BoardController {
  /**
   * GET /api/board/unread-summary
   */
  async getUnreadSummary(req, res) {
    try {
      const summary = await boardRepository.getUnreadSummary(req.user.id, isUserPrivileged(req));
      return sendSuccess(res, 200, summary);
    } catch (error) {
      console.error('Errore in getUnreadSummary:', error);
      return sendError(res, 500, 'Errore nel recupero del riepilogo bacheca.');
    }
  }

  /**
   * GET /api/board?status=...&unreadOnly=...
   */
  async listMessages(req, res) {
    try {
      const { status, unreadOnly } = req.query;
      if (status && !boardRepository.constructor.VALID_STATUSES.includes(String(status).toUpperCase())) {
        return sendError(res, 400, 'Stato workflow non valido. Valori ammessi: INFO, DA_GESTIRE, RISOLTO.');
      }

      const messages = await boardRepository.findMessages(req.user.id, isUserPrivileged(req), {
        status,
        unreadOnly
      });
      return sendSuccess(res, 200, messages);
    } catch (error) {
      console.error('Errore in listMessages:', error);
      return sendError(res, 500, 'Errore nel recupero dei messaggi della bacheca.');
    }
  }

  /**
   * POST /api/board
   */
  async createMessage(req, res) {
    try {
      const privileged = isUserPrivileged(req);
      const {
        target_scope,
        target_user_id,
        target_shift_date,
        title,
        body,
        workflow_status
      } = req.body || {};

      if (!title || !String(title).trim() || !body || !String(body).trim()) {
        return sendError(res, 400, 'Titolo e testo del messaggio sono obbligatori.');
      }

      const requestedScope = target_scope ? String(target_scope).toUpperCase() : (privileged ? null : 'OFFICE_ONLY');
      if (!requestedScope || !boardRepository.constructor.VALID_SCOPES.includes(requestedScope)) {
        return sendError(res, 400, 'Destinatario (target_scope) non valido.');
      }

      if (!privileged) {
        if (requestedScope !== 'OFFICE_ONLY') {
          return sendError(res, 403, 'I docenti possono inviare comunicazioni solo alla segreteria (OFFICE_ONLY).');
        }
        if (workflow_status && String(workflow_status).toUpperCase() !== 'DA_GESTIRE') {
          return sendError(res, 403, 'I docenti possono creare solo comunicazioni con stato DA_GESTIRE.');
        }
      }

      const resolvedStatus = workflow_status
        ? String(workflow_status).toUpperCase()
        : (privileged ? 'INFO' : 'DA_GESTIRE');

      if (!boardRepository.constructor.VALID_STATUSES.includes(resolvedStatus)) {
        return sendError(res, 400, 'Stato workflow non valido. Valori ammessi: INFO, DA_GESTIRE, RISOLTO.');
      }

      if (requestedScope === 'SINGLE_USER' && !target_user_id) {
        return sendError(res, 400, 'Per target_scope SINGLE_USER è obbligatorio specificare target_user_id.');
      }

      if (requestedScope === 'SHIFT_DATE' && !target_shift_date) {
        return sendError(res, 400, 'Per target_scope SHIFT_DATE è obbligatorio specificare target_shift_date.');
      }

      const created = await boardRepository.createMessage({
        authorId: req.user.id,
        targetScope: requestedScope,
        targetUserId: requestedScope === 'SINGLE_USER' ? target_user_id : null,
        targetShiftDate: requestedScope === 'SHIFT_DATE' ? target_shift_date : null,
        title: String(title),
        body: String(body),
        workflowStatus: resolvedStatus
      });

      return sendSuccess(res, 201, created);
    } catch (error) {
      console.error('Errore in createMessage:', error);
      return sendError(res, 500, 'Errore nella creazione del messaggio in bacheca.');
    }
  }

  /**
   * POST /api/board/:id/read
   */
  async markAsRead(req, res) {
    try {
      const { id } = req.params;
      const privileged = isUserPrivileged(req);

      const access = await boardRepository.canUserAccessMessage(id, req.user.id, privileged);
      if (!access.exists) {
        return sendError(res, 404, 'Messaggio non trovato.');
      }
      if (!access.allowed) {
        return sendError(res, 403, 'Non hai i permessi per accedere a questo messaggio.');
      }

      const result = await boardRepository.markAsRead(id, req.user.id);
      return sendSuccess(res, 200, result);
    } catch (error) {
      console.error('Errore in markAsRead:', error);
      return sendError(res, 500, 'Errore nella conferma di lettura del messaggio.');
    }
  }

  /**
   * PATCH /api/board/:id/status
   */
  async updateStatus(req, res) {
    try {
      const { id } = req.params;
      const { workflow_status } = req.body || {};
      const privileged = isUserPrivileged(req);

      const nextStatus = workflow_status ? String(workflow_status).toUpperCase() : '';
      if (!boardRepository.constructor.VALID_STATUSES.includes(nextStatus)) {
        return sendError(res, 400, 'Stato workflow non valido. Valori ammessi: INFO, DA_GESTIRE, RISOLTO.');
      }

      const access = await boardRepository.canUserAccessMessage(id, req.user.id, privileged);
      if (!access.exists) {
        return sendError(res, 404, 'Messaggio non trovato.');
      }
      if (!access.allowed) {
        return sendError(res, 403, 'Non hai i permessi per aggiornare questo messaggio.');
      }

      const updated = await boardRepository.updateStatus(id, nextStatus, req.user.id);
      return sendSuccess(res, 200, updated);
    } catch (error) {
      console.error('Errore in updateStatus:', error);
      return sendError(res, 500, 'Errore nell\'aggiornamento dello stato del messaggio.');
    }
  }
}

module.exports = new BoardController();
