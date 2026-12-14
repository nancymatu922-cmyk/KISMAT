import { z } from 'zod'
import { roles, uuidSchema, validate } from '../lib/validation.js'

export function registerUsersRoutes(api, { pool, recordAudit, requireRoles }) {
  api.get('/users', requireRoles('owner', 'admin'), async (req, res) => {
    const result = await pool.query(
      `SELECT u.id,u.email,u.display_name,m.role,m.created_at
       FROM organization_members m JOIN users u ON u.id=m.user_id
       WHERE m.organization_id=$1 AND u.disabled_at IS NULL ORDER BY m.created_at`,
      [req.auth.organization_id],
    )
    res.json(result.rows)
  })

  api.patch('/users/:id/role', requireRoles('owner'), async (req, res) => {
    validate(uuidSchema, req.params.id)
    const input = validate(z.object({ role: z.enum(roles) }), req.body)
    const result = await pool.query(
      `UPDATE organization_members SET role=$3
       WHERE organization_id=$1 AND user_id=$2 AND role <> 'owner'
       RETURNING user_id,role`,
      [req.auth.organization_id, req.params.id, input.role],
    )
    if (!result.rowCount) return res.status(404).json({ error: 'Member not found or owner role cannot be changed here.' })
    await recordAudit(req, 'member.role_changed', 'user', req.params.id, { role: input.role })
    res.json(result.rows[0])
  })
}


