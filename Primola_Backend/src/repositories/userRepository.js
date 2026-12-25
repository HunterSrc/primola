const db = require('../config/database');
const bcrypt = require('bcryptjs');
const groupRepository = require('./groupRepository');

const VALID_STATUSES = ['PENDING', 'APPROVED', 'REJECTED', 'DISABLED'];

class UserRepository {
  /**
   * Cerca un utente tramite email comprensivo di gruppi associati
   * @param {string} email 
   * @returns {Promise<Object|null>}
   */
  async findByEmail(email) {
    const query = `
      SELECT u.id, u.email, u.password_hash, 
             COALESCE(u.first_name, u.nome) AS first_name,
             COALESCE(u.last_name, u.cognome) AS last_name,
             u.phone, u.role, COALESCE(u.status, 'APPROVED') AS status,
             u.password_reset_requested_at,
             COALESCE(u.must_change_password, false) AS must_change_password,
             u.created_at, u.updated_at
      FROM users u
      WHERE LOWER(u.email) = LOWER($1)
      LIMIT 1
    `;
    const result = await db.query(query, [email.trim()]);
    if (result.rows.length === 0) return null;

    const user = result.rows[0];
    user.nome = user.first_name || '';
    user.cognome = user.last_name || '';
    user.groups = await groupRepository.getUserGroups(user.id);
    if (user.groups.length === 0 && user.role) {
      user.groups = [user.role === 'STAFF' ? 'TEACHER' : user.role];
    }
    return user;
  }

  /**
   * Cerca un utente tramite ID comprensivo di gruppi
   * @param {string} id 
   * @returns {Promise<Object|null>}
   */
  async findById(id) {
    const query = `
      SELECT u.id, u.email,
             COALESCE(u.first_name, u.nome) AS first_name,
             COALESCE(u.last_name, u.cognome) AS last_name,
             u.phone, u.role, COALESCE(u.status, 'APPROVED') AS status,
             u.password_reset_requested_at,
             COALESCE(u.must_change_password, false) AS must_change_password,
             u.created_at, u.updated_at
      FROM users u
      WHERE u.id = $1
    `;
    const result = await db.query(query, [id]);
    if (result.rows.length === 0) return null;

    const user = result.rows[0];
    user.nome = user.first_name || '';
    user.cognome = user.last_name || '';
    user.groups = await groupRepository.getUserGroups(user.id);
    if (user.groups.length === 0 && user.role) {
      user.groups = [user.role === 'STAFF' ? 'TEACHER' : user.role];
    }
    return user;
  }

  /**
   * Lista tutti gli utenti con i loro gruppi
   * @returns {Promise<Array>}
   */
  async findAll() {
    const query = `
      SELECT u.id, u.email,
             COALESCE(u.first_name, u.nome) AS first_name,
             COALESCE(u.last_name, u.cognome) AS last_name,
             u.phone, u.role, COALESCE(u.status, 'APPROVED') AS status,
             u.password_reset_requested_at,
             COALESCE(u.must_change_password, false) AS must_change_password,
             u.created_at, u.updated_at
      FROM users u
      ORDER BY COALESCE(u.last_name, u.cognome) ASC, COALESCE(u.first_name, u.nome) ASC
    `;
    const result = await db.query(query);
    const users = [];
    for (const row of result.rows) {
      row.nome = row.first_name || '';
      row.cognome = row.last_name || '';
      row.groups = await groupRepository.getUserGroups(row.id);
      if (row.groups.length === 0 && row.role) {
        row.groups = [row.role === 'STAFF' ? 'TEACHER' : row.role];
      }
      users.push(row);
    }
    return users;
  }

  /**
   * Crea un nuovo utente con eventuale password e lista gruppi
   */
  async create({ email, password, password_hash, first_name, last_name, phone, nome, cognome, role = 'TEACHER', groups = [], status = 'APPROVED' }) {
    const fn = first_name || nome || '';
    const ln = last_name || cognome || '';
    const hash = password_hash || (password ? await bcrypt.hash(password, 10) : await bcrypt.hash('Primola2026!', 10));

    const client = await db.getClient ? await db.getClient() : null;
    const query = `
      INSERT INTO users (email, password_hash, first_name, last_name, phone, nome, cognome, role, status)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
      RETURNING id, email, first_name, last_name, phone, status, created_at, updated_at
    `;
    const params = [email.toLowerCase().trim(), hash, fn, ln, phone || null, fn, ln, role, status];

    try {
      if (client) await client.query('BEGIN');
      const executor = client || db;
      const result = await executor.query(query, params);
      const user = result.rows[0];
      user.nome = user.first_name;
      user.cognome = user.last_name;

      const assignedGroups = groups && groups.length > 0 ? groups : [role];
      user.groups = await groupRepository.setUserGroups(user.id, assignedGroups, client);

      if (client) await client.query('COMMIT');
      return user;
    } catch (err) {
      if (client) await client.query('ROLLBACK');
      throw err;
    } finally {
      if (client && client.release) client.release();
    }
  }

  /**
   * Aggiorna lo stato di un utente (PENDING, APPROVED, REJECTED, DISABLED)
   */
  async updateStatus(id, status) {
    if (!VALID_STATUSES.includes(status)) {
      throw new Error(`Stato non valido: ${status}`);
    }
    const query = `
      UPDATE users 
      SET status = $1, updated_at = NOW() 
      WHERE id = $2 
      RETURNING id, email, first_name, last_name, phone, status, created_at, updated_at
    `;
    const result = await db.query(query, [status, id]);
    if (result.rows.length === 0) return null;
    return await this.findById(id);
  }

  /**
   * Aggiorna utente esistente
   */
  async update(id, { email, password, first_name, last_name, phone, groups, status }, canEditAdminFields = false) {
    const existing = await this.findById(id);
    if (!existing) return null;

    const updates = [];
    const params = [];
    let paramIndex = 1;

    if (email !== undefined) {
      updates.push(`email = $${paramIndex++}`);
      params.push(email.toLowerCase().trim());
    }
    if (first_name !== undefined) {
      updates.push(`first_name = $${paramIndex++}`);
      params.push(first_name);
      updates.push(`nome = $${paramIndex++}`);
      params.push(first_name);
    }
    if (last_name !== undefined) {
      updates.push(`last_name = $${paramIndex++}`);
      params.push(last_name);
      updates.push(`cognome = $${paramIndex++}`);
      params.push(last_name);
    }
    if (phone !== undefined) {
      updates.push(`phone = $${paramIndex++}`);
      params.push(phone);
    }
    if (password) {
      const hash = await bcrypt.hash(password, 10);
      updates.push(`password_hash = $${paramIndex++}`);
      params.push(hash);
    }
    if (status !== undefined && canEditAdminFields) {
      if (VALID_STATUSES.includes(status)) {
        updates.push(`status = $${paramIndex++}`);
        params.push(status);
      }
    }

    const client = await db.getClient ? await db.getClient() : null;
    try {
      if (client) await client.query('BEGIN');
      const executor = client || db;

      if (updates.length > 0) {
        params.push(id);
        const query = `
          UPDATE users 
          SET ${updates.join(', ')}, updated_at = NOW() 
          WHERE id = $${paramIndex}
          RETURNING id, email, first_name, last_name, phone, status, created_at, updated_at
        `;
        await executor.query(query, params);
      }

      if (canEditAdminFields && Array.isArray(groups)) {
        await groupRepository.setUserGroups(id, groups, client);
      }

      if (client) await client.query('COMMIT');
      return await this.findById(id);
    } catch (err) {
      if (client) await client.query('ROLLBACK');
      throw err;
    } finally {
      if (client && client.release) client.release();
    }
  }

  /**
   * Cerca un utente tramite ID includendo password_hash (per verifica cambio password)
   */
  async findAuthById(id) {
    const query = `
      SELECT u.id, u.email, u.password_hash,
             COALESCE(u.first_name, u.nome) AS first_name,
             COALESCE(u.last_name, u.cognome) AS last_name,
             COALESCE(u.status, 'APPROVED') AS status,
             COALESCE(u.must_change_password, false) AS must_change_password
      FROM users u
      WHERE u.id = $1
    `;
    const result = await db.query(query, [id]);
    return result.rows[0] || null;
  }

  /**
   * Conta gli amministratori attivi (status = APPROVED e ruolo/gruppo ADMIN)
   */
  async countActiveAdmins() {
    const query = `
      SELECT COUNT(DISTINCT u.id) AS total
      FROM users u
      LEFT JOIN user_groups ug ON ug.user_id = u.id
      WHERE COALESCE(u.status, 'APPROVED') = 'APPROVED'
        AND (UPPER(COALESCE(ug.group_name, '')) = 'ADMIN' OR UPPER(COALESCE(u.role, '')) = 'ADMIN')
    `;
    const result = await db.query(query);
    return Number((result.rows[0] && result.rows[0].total) || 0);
  }

  /**
   * Disabilita logicamente un utente (soft-disable)
   */
  async softDisable(id) {
    const query = `
      UPDATE users
      SET status = 'DISABLED', updated_at = NOW()
      WHERE id = $1
      RETURNING id
    `;
    const result = await db.query(query, [id]);
    if (result.rows.length === 0) return null;
    return await this.findById(id);
  }

  /**
   * Registra richiesta di reset password
   */
  async requestPasswordReset(id) {
    const query = `
      UPDATE users
      SET password_reset_requested_at = NOW(), updated_at = NOW()
      WHERE id = $1
      RETURNING id
    `;
    const result = await db.query(query, [id]);
    if (result.rows.length === 0) return null;
    return await this.findById(id);
  }

  /**
   * Imposta password temporanea (admin reset) e forza cambio password al prossimo accesso
   */
  async resetPassword(id, tempPassword) {
    const hash = await bcrypt.hash(tempPassword, 10);
    const query = `
      UPDATE users
      SET password_hash = $1,
          must_change_password = true,
          password_reset_requested_at = NULL,
          updated_at = NOW()
      WHERE id = $2
      RETURNING id
    `;
    const result = await db.query(query, [hash, id]);
    if (result.rows.length === 0) return null;
    return await this.findById(id);
  }

  /**
   * Aggiorna la password utente e rimuove il flag must_change_password
   */
  async changePassword(id, newPassword) {
    const hash = await bcrypt.hash(newPassword, 10);
    const query = `
      UPDATE users
      SET password_hash = $1,
          must_change_password = false,
          password_reset_requested_at = NULL,
          updated_at = NOW()
      WHERE id = $2
      RETURNING id
    `;
    const result = await db.query(query, [hash, id]);
    if (result.rows.length === 0) return null;
    return await this.findById(id);
  }

  /**
   * Elimina un utente (mantenuto per eventuale uso interno)
   */
  async delete(id) {
    const result = await db.query('DELETE FROM users WHERE id = $1 RETURNING id', [id]);
    return result.rowCount > 0;
  }
}

module.exports = new UserRepository();
module.exports.VALID_STATUSES = VALID_STATUSES;
