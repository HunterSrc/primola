const db = require('../config/database');

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

class AuditRepository {
  /**
   * Registra un'azione nel registro audit_logs.
   * Non solleva eccezioni per non interrompere le operazioni principali.
   */
  async logAction({
    req = null,
    client = null,
    actorUserId = undefined,
    actorName = undefined,
    actorRole = undefined,
    entityType,
    entityId = null,
    action,
    summary,
    details = {}
  }) {
    try {
      const executor = client || db;
      if (!executor || typeof executor.query !== 'function') {
        return null;
      }

      let resolvedUserId = actorUserId !== undefined ? actorUserId : (req && req.user ? req.user.id : null);
      let resolvedActorName = actorName;
      if (resolvedActorName === undefined) {
        if (req && req.user) {
          resolvedActorName =
            req.user.name ||
            [req.user.first_name, req.user.last_name].filter(Boolean).join(' ').trim() ||
            req.user.email ||
            null;
        } else {
          resolvedActorName = null;
        }
      }

      let resolvedActorRole = actorRole;
      if (resolvedActorRole === undefined) {
        if (req && req.user) {
          if (Array.isArray(req.user.groups) && req.user.groups.length > 0) {
            resolvedActorRole = String(req.user.groups[0]).toUpperCase();
          } else if (req.user.role) {
            resolvedActorRole = String(req.user.role).toUpperCase();
          } else {
            resolvedActorRole = null;
          }
        } else {
          resolvedActorRole = null;
        }
      }

      // Verifica che actor_user_id sia un UUID valido ed esista in users per evitare errori FK in transazione
      if (resolvedUserId) {
        if (!UUID_REGEX.test(String(resolvedUserId))) {
          resolvedUserId = null;
        } else {
          const userCheck = await executor.query('SELECT id FROM users WHERE id = $1', [resolvedUserId]);
          if (userCheck.rows.length === 0) {
            resolvedUserId = null;
          }
        }
      } else {
        resolvedUserId = null;
      }

      const query = `
        INSERT INTO audit_logs (
          actor_user_id, actor_name, actor_role, entity_type, entity_id, action, summary, details
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb)
        RETURNING *
      `;

      const params = [
        resolvedUserId,
        resolvedActorName ? String(resolvedActorName).slice(0, 150) : null,
        resolvedActorRole ? String(resolvedActorRole).slice(0, 30) : null,
        String(entityType).slice(0, 50),
        entityId !== null && entityId !== undefined ? String(entityId).slice(0, 100) : null,
        String(action).slice(0, 40),
        String(summary),
        JSON.stringify(details || {})
      ];

      const result = await executor.query(query, params);
      return result.rows[0] || null;
    } catch (error) {
      console.error('Errore registrazione audit log:', error.message);
      return null;
    }
  }

  /**
   * Ricerca i log di audit con filtri opzionali
   */
  async findLogs({ entityType, from, to, limit = 100 } = {}) {
    const conditions = [];
    const params = [];
    let idx = 1;

    if (entityType) {
      conditions.push(`entity_type = $${idx++}`);
      params.push(String(entityType).trim().toUpperCase());
    }

    if (from) {
      conditions.push(`created_at >= $${idx++}::timestamptz`);
      params.push(from);
    }

    if (to) {
      const toValue = /^\d{4}-\d{2}-\d{2}$/.test(String(to).trim())
        ? `${String(to).trim()}T23:59:59.999Z`
        : to;
      conditions.push(`created_at <= $${idx++}::timestamptz`);
      params.push(toValue);
    }

    const parsedLimit = Math.min(Math.max(parseInt(limit, 10) || 100, 1), 500);
    params.push(parsedLimit);

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const query = `
      SELECT id, actor_user_id, actor_name, actor_role, entity_type, entity_id, action, summary, details, created_at
      FROM audit_logs
      ${whereClause}
      ORDER BY created_at DESC
      LIMIT $${idx}
    `;

    const result = await db.query(query, params);
    return result.rows;
  }
}

module.exports = new AuditRepository();
