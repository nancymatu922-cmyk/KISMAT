import { customerInput, uuidSchema, validate } from '../lib/validation.js'

export function registerCustomersRoutes(api, { pool, recordAudit, requireRoles }) {
  api.get('/customers', async (req, res) => {
    const result = await pool.query(
      `SELECT id, name, email, phone, company, address, created_at
       FROM customers WHERE organization_id = $1 AND archived_at IS NULL
       ORDER BY name`,
      [req.auth.organization_id],
    )
    res.json(result.rows)
  })

  api.post('/customers', async (req, res) => {
    const input = validate(customerInput, req.body)
    const result = await pool.query(
      `INSERT INTO customers (organization_id, name, email, phone, company, address)
       VALUES ($1, $2, NULLIF($3, ''), NULLIF($4, ''), NULLIF($5, ''), NULLIF($6, ''))
       RETURNING id, name, email, phone, company, address, created_at`,
      [req.auth.organization_id, input.name, input.email || '', input.phone || '', input.company || '', input.address || ''],
    )
    await recordAudit(req, 'customer.created', 'customer', result.rows[0].id)
    res.status(201).json(result.rows[0])
  })

  api.patch('/customers/:id', async (req, res) => {
    validate(uuidSchema, req.params.id)
    const input = validate(customerInput, req.body)
    const result = await pool.query(
      `UPDATE customers SET name=$3, email=NULLIF($4,''), phone=NULLIF($5,''),
       company=NULLIF($6,''), address=NULLIF($7,''), updated_at=now()
       WHERE id=$1 AND organization_id=$2 AND archived_at IS NULL
       RETURNING id, name, email, phone, company, address, created_at`,
      [req.params.id, req.auth.organization_id, input.name, input.email || '', input.phone || '', input.company || '', input.address || ''],
    )
    if (!result.rowCount) return res.status(404).json({ error: 'Customer not found.' })
    await recordAudit(req, 'customer.updated', 'customer', req.params.id)
    res.json(result.rows[0])
  })

  api.delete('/customers/:id', requireRoles('owner', 'admin'), async (req, res) => {
    validate(uuidSchema, req.params.id)
    const result = await pool.query(
      `UPDATE customers SET archived_at=now(), updated_at=now()
       WHERE id=$1 AND organization_id=$2 AND archived_at IS NULL RETURNING id`,
      [req.params.id, req.auth.organization_id],
    )
    if (!result.rowCount) return res.status(404).json({ error: 'Customer not found.' })
    await recordAudit(req, 'customer.archived', 'customer', req.params.id)
    res.status(204).end()
  })
}


