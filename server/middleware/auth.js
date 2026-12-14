import { clearSession } from './session.js'

export function requireAuth(pool) {
  return async (req, res, next) => {
    if (!req.session.userId || !req.session.organizationId) {
      return res.status(401).json({ error: 'Sign in to continue.' })
    }
    try {
      const result = await pool.query(
        `SELECT u.id, u.email, u.display_name, m.organization_id, m.role, o.name AS organization_name
         FROM users u
         JOIN organization_members m ON m.user_id = u.id
         JOIN organizations o ON o.id = m.organization_id
         WHERE u.id = $1 AND m.organization_id = $2 AND u.disabled_at IS NULL`,
        [req.session.userId, req.session.organizationId],
      )
      if (!result.rowCount) {
        await clearSession(req, res)
        return res.status(401).json({ error: 'Your session is no longer valid. Sign in again.' })
      }
      req.auth = result.rows[0]
      next()
    } catch (error) {
      next(error)
    }
  }
}

export function requireRoles(...allowedRoles) {
  return (req, res, next) => {
    if (!allowedRoles.includes(req.auth.role)) {
      return res.status(403).json({ error: 'Your account does not have permission for this action.' })
    }
    next()
  }
}

export function createAudit(pool) {
  return async (req, action, entityType, entityId, details = {}) => {
    await pool.query(
      `INSERT INTO audit_logs (organization_id, actor_id, action, entity_type, entity_id, details)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [req.auth.organization_id, req.auth.id, action, entityType, entityId || null, details],
    )
  }
}
