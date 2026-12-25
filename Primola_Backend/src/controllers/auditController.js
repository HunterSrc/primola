const auditRepository = require('../repositories/auditRepository');
const { sendSuccess, sendError } = require('../utils/responseFormat');

class AuditController {
  /**
   * GET /api/audit-logs (solo ADMIN)
   */
  async listLogs(req, res) {
    try {
      const { entityType, from, to, limit } = req.query;
      const logs = await auditRepository.findLogs({
        entityType,
        from,
        to,
        limit
      });
      return sendSuccess(res, 200, logs);
    } catch (error) {
      console.error('Errore in listLogs:', error);
      return sendError(res, 500, 'Errore nel recupero dei log di audit.');
    }
  }
}

module.exports = new AuditController();
