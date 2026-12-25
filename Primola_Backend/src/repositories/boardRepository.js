const db = require('../config/database');

const VALID_SCOPES = ['ALL_STAFF', 'OFFICE_ONLY', 'SINGLE_USER', 'SHIFT_DATE'];
const VALID_STATUSES = ['INFO', 'DA_GESTIRE', 'RISOLTO'];
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FALLBACK_UUID = '00000000-0000-0000-0000-000000000000';

const safeUuid = (val) => (val && UUID_REGEX.test(String(val)) ? String(val) : FALLBACK_UUID);

const formatUserName = (user) => {
  if (!user) return '';
  const fn = user.first_name || user.nome || '';
  const ln = user.last_name || user.cognome || '';
  return [fn, ln].filter(Boolean).join(' ').trim() || user.email || '';
};

const buildVisibilityClause = (isPrivileged, userIdParamIdx = 1) => {
  if (isPrivileged) {
    return 'TRUE';
  }
  return `(
    m.author_id = $${userIdParamIdx}
    OR m.target_scope = 'ALL_STAFF'
    OR (m.target_scope = 'SINGLE_USER' AND m.target_user_id = $${userIdParamIdx})
    OR (
      m.target_scope = 'SHIFT_DATE'
      AND m.target_shift_date IS NOT NULL
      AND m.target_shift_date IN (
        SELECT ts.shift_date FROM teacher_shifts ts
        WHERE ts.user_id = $${userIdParamIdx}
      )
    )
  )`;
};

class BoardRepository {
  async _enrichMessages(rows, userId) {
    if (!rows || rows.length === 0) return [];
    const uid = safeUuid(userId);

    const [usersRes, readsRes] = await Promise.all([
      db.query('SELECT id, email, first_name, last_name, nome, cognome FROM users'),
      db.query('SELECT message_id, read_at FROM board_message_reads WHERE user_id = $1', [uid])
    ]);

    const userMap = new Map();
    for (const u of usersRes.rows) {
      userMap.set(u.id, u);
    }

    const readMap = new Map();
    for (const r of readsRes.rows) {
      readMap.set(r.message_id, r.read_at);
    }

    return rows.map((m) => {
      const author = m.author_id ? userMap.get(m.author_id) : null;
      const target = m.target_user_id ? userMap.get(m.target_user_id) : null;
      const resolver = m.resolved_by ? userMap.get(m.resolved_by) : null;
      const readAt = readMap.get(m.id) || null;

      return {
        ...m,
        author_name: formatUserName(author),
        author_email: author ? author.email : null,
        target_user_name: formatUserName(target),
        resolved_by_name: formatUserName(resolver),
        is_read: Boolean(readAt),
        read_at: readAt
      };
    });
  }

  async getUnreadSummary(userId, isPrivileged) {
    const uid = safeUuid(userId);
    const visibilityClause = buildVisibilityClause(isPrivileged, 1);
    const params = isPrivileged ? [] : [uid];

    const [msgsRes, readsRes] = await Promise.all([
      db.query(`SELECT m.id, m.workflow_status FROM board_messages m WHERE ${visibilityClause}`, params),
      db.query('SELECT message_id FROM board_message_reads WHERE user_id = $1', [uid])
    ]);

    const readSet = new Set(readsRes.rows.map(r => r.message_id));
    let unreadCount = 0;
    let toHandleCount = 0;

    for (const msg of msgsRes.rows) {
      if (!readSet.has(msg.id)) unreadCount += 1;
      if (msg.workflow_status === 'DA_GESTIRE') toHandleCount += 1;
    }

    return {
      unread_count: unreadCount,
      to_handle_count: toHandleCount
    };
  }

  async findMessages(userId, isPrivileged, { status, unreadOnly } = {}) {
    const uid = safeUuid(userId);
    const conditions = [];
    const params = [];
    let idx = 1;

    if (!isPrivileged) {
      conditions.push(buildVisibilityClause(false, idx++));
      params.push(uid);
    }

    if (status && VALID_STATUSES.includes(String(status).toUpperCase())) {
      conditions.push(`m.workflow_status = $${idx++}`);
      params.push(String(status).toUpperCase());
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const query = `
      SELECT
        m.id,
        m.author_id,
        m.target_scope,
        m.target_user_id,
        m.target_shift_date,
        m.title,
        m.body,
        m.workflow_status,
        m.resolved_by,
        m.resolved_at,
        m.created_at,
        m.updated_at
      FROM board_messages m
      ${whereClause}
      ORDER BY m.created_at DESC
    `;

    const result = await db.query(query, params);
    const enriched = await this._enrichMessages(result.rows, uid);

    if (unreadOnly === true || unreadOnly === 'true') {
      return enriched.filter(m => !m.is_read);
    }
    return enriched;
  }

  async findById(id, userId = null) {
    const query = `
      SELECT
        m.id,
        m.author_id,
        m.target_scope,
        m.target_user_id,
        m.target_shift_date,
        m.title,
        m.body,
        m.workflow_status,
        m.resolved_by,
        m.resolved_at,
        m.created_at,
        m.updated_at
      FROM board_messages m
      WHERE m.id = $1
    `;
    const result = await db.query(query, [id]);
    if (result.rows.length === 0) return null;
    const enriched = await this._enrichMessages(result.rows, userId);
    return enriched[0] || null;
  }

  async canUserAccessMessage(messageId, userId, isPrivileged) {
    const existsRes = await db.query('SELECT id FROM board_messages WHERE id = $1', [messageId]);
    if (existsRes.rows.length === 0) {
      return { exists: false, allowed: false };
    }
    if (isPrivileged) {
      return { exists: true, allowed: true };
    }
    const uid = safeUuid(userId);
    const visibilityClause = buildVisibilityClause(false, 2);
    const accessRes = await db.query(
      `SELECT m.id FROM board_messages m WHERE m.id = $1 AND ${visibilityClause}`,
      [messageId, uid]
    );
    return { exists: true, allowed: accessRes.rows.length > 0 };
  }

  async createMessage({
    authorId,
    targetScope,
    targetUserId = null,
    targetShiftDate = null,
    title,
    body,
    workflowStatus = 'DA_GESTIRE',
    markAuthorRead = true
  }) {
    const resolvedAuthorId = authorId && UUID_REGEX.test(String(authorId)) ? authorId : null;
    const query = `
      INSERT INTO board_messages (
        author_id, target_scope, target_user_id, target_shift_date, title, body, workflow_status
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7)
      RETURNING id
    `;
    const result = await db.query(query, [
      resolvedAuthorId,
      targetScope,
      targetUserId || null,
      targetShiftDate || null,
      title.trim(),
      body.trim(),
      workflowStatus
    ]);
    const createdId = result.rows[0].id;

    if (markAuthorRead && resolvedAuthorId) {
      await db.query(
        `INSERT INTO board_message_reads (message_id, user_id)
         VALUES ($1, $2)
         ON CONFLICT (message_id, user_id) DO NOTHING`,
        [createdId, resolvedAuthorId]
      );
    }

    return await this.findById(createdId, resolvedAuthorId);
  }

  async markAsRead(messageId, userId) {
    const uid = safeUuid(userId);
    await db.query(
      `INSERT INTO board_message_reads (message_id, user_id)
       VALUES ($1, $2)
       ON CONFLICT (message_id, user_id) DO NOTHING`,
      [messageId, uid]
    );
    return { message_id: messageId, user_id: uid, is_read: true };
  }

  async updateStatus(messageId, workflowStatus, resolvedByUserId) {
    const isResolved = workflowStatus === 'RISOLTO';
    const resolverId = isResolved && resolvedByUserId && UUID_REGEX.test(String(resolvedByUserId))
      ? resolvedByUserId
      : null;

    const query = `
      UPDATE board_messages
      SET workflow_status = $1,
          resolved_by = $2,
          resolved_at = ${isResolved ? 'NOW()' : 'NULL'},
          updated_at = NOW()
      WHERE id = $3
      RETURNING id
    `;
    const result = await db.query(query, [workflowStatus, resolverId, messageId]);
    if (result.rows.length === 0) return null;
    return await this.findById(messageId, resolvedByUserId);
  }
}

BoardRepository.VALID_SCOPES = VALID_SCOPES;
BoardRepository.VALID_STATUSES = VALID_STATUSES;

module.exports = new BoardRepository();
module.exports.VALID_SCOPES = VALID_SCOPES;
module.exports.VALID_STATUSES = VALID_STATUSES;
