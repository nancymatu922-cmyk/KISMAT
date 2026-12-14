import { expenseInput, uuidSchema, validate } from '../lib/validation.js'

export function registerExpensesRoutes(api, { pool, recordAudit, requireRoles }) {
  api.get('/expenses', async (req, res) => {
    const result = await pool.query(
      `SELECT id,description,category,vendor,amount,incurred_on,notes,created_at
       FROM expenses WHERE organization_id=$1 AND archived_at IS NULL ORDER BY incurred_on DESC,created_at DESC`,
      [req.auth.organization_id],
    )
    res.json(result.rows)
  })

  api.post('/expenses', async (req, res) => {
    const input = validate(expenseInput, req.body)
    const result = await pool.query(
      `INSERT INTO expenses (organization_id,description,category,vendor,amount,incurred_on,notes)
       VALUES ($1,$2,$3,NULLIF($4,''),$5,COALESCE($6::date,(now() AT TIME ZONE (SELECT timezone FROM business_settings WHERE organization_id=$1))::date),NULLIF($7,''))
       RETURNING id,description,category,vendor,amount,incurred_on,notes,created_at`,
      [req.auth.organization_id, input.description, input.category, input.vendor || '', input.amount, input.incurredOn || null, input.notes || ''],
    )
    await recordAudit(req, 'expense.created', 'expense', result.rows[0].id)
    res.status(201).json(result.rows[0])
  })

  api.patch('/expenses/:id', async (req, res) => {
    validate(uuidSchema, req.params.id)
    const input = validate(expenseInput, req.body)
    const result = await pool.query(
      `UPDATE expenses SET description=$3,category=$4,vendor=NULLIF($5,''),
       amount=$6,incurred_on=COALESCE($7::date,(now() AT TIME ZONE (SELECT timezone FROM business_settings WHERE organization_id=$2))::date),notes=NULLIF($8,'')
       WHERE id=$1 AND organization_id=$2 AND archived_at IS NULL
       RETURNING id,description,category,vendor,amount,incurred_on,notes,created_at`,
      [req.params.id, req.auth.organization_id, input.description, input.category, input.vendor || '', input.amount, input.incurredOn || null, input.notes || ''],
    )
    if (!result.rowCount) return res.status(404).json({ error: 'Expense not found.' })
    await recordAudit(req, 'expense.updated', 'expense', req.params.id)
    res.json(result.rows[0])
  })

  api.delete('/expenses/:id', requireRoles('owner', 'admin', 'accountant'), async (req, res) => {
    validate(uuidSchema, req.params.id)
    const result = await pool.query(
      `UPDATE expenses SET archived_at=now() WHERE id=$1 AND organization_id=$2 AND archived_at IS NULL RETURNING id`,
      [req.params.id, req.auth.organization_id],
    )
    if (!result.rowCount) return res.status(404).json({ error: 'Expense not found.' })
    await recordAudit(req, 'expense.deleted', 'expense', req.params.id)
    res.status(204).end()
  })
}


