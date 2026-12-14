import { z } from 'zod'
import { productInput, uuidSchema, validate } from '../lib/validation.js'

export function registerProductsRoutes(api, { pool, recordAudit, requireRoles }) {
  api.get('/products', async (req, res) => {
    const result = await pool.query(
      `SELECT id, sku, name, description, quantity, unit_price, created_at
       FROM products WHERE organization_id=$1 AND archived_at IS NULL ORDER BY name`,
      [req.auth.organization_id],
    )
    res.json(result.rows)
  })

  api.post('/products', async (req, res) => {
    const input = validate(productInput, req.body)
    try {
      const result = await pool.query(
        `INSERT INTO products (organization_id, sku, name, description, quantity, unit_price)
         VALUES ($1,$2,$3,NULLIF($4,''),$5,$6) RETURNING *`,
        [req.auth.organization_id, input.sku, input.name, input.description || '', input.quantity, input.unitPrice],
      )
      await recordAudit(req, 'product.created', 'product', result.rows[0].id)
      res.status(201).json(result.rows[0])
    } catch (error) {
      if (error.code === '23505') return res.status(409).json({ error: 'That SKU is already in use.' })
      throw error
    }
  })

  api.patch('/products/:id', async (req, res) => {
    validate(uuidSchema, req.params.id)
    const input = validate(productInput, req.body)
    try {
      const result = await pool.query(
        `UPDATE products SET sku=$3,name=$4,description=NULLIF($5,''),quantity=$6,
         unit_price=$7,updated_at=now()
         WHERE id=$1 AND organization_id=$2 AND archived_at IS NULL RETURNING *`,
        [req.params.id, req.auth.organization_id, input.sku, input.name, input.description || '', input.quantity, input.unitPrice],
      )
      if (!result.rowCount) return res.status(404).json({ error: 'Product not found.' })
      await recordAudit(req, 'product.updated', 'product', req.params.id)
      res.json(result.rows[0])
    } catch (error) {
      if (error.code === '23505') return res.status(409).json({ error: 'That SKU is already in use.' })
      throw error
    }
  })

  api.patch('/products/:id/stock', async (req, res) => {
    validate(uuidSchema, req.params.id)
    const input = validate(z.object({
      adjustment: z.number().int().min(-100000000).max(100000000).refine((value) => value !== 0),
    }), req.body)
    const result = await pool.query(
      `UPDATE products SET quantity=quantity+$3, updated_at=now()
       WHERE id=$1 AND organization_id=$2 AND archived_at IS NULL AND quantity+$3>=0
       RETURNING id,sku,name,quantity,unit_price`,
      [req.params.id, req.auth.organization_id, input.adjustment],
    )
    if (!result.rowCount) return res.status(409).json({ error: 'Product not found or adjustment would make stock negative.' })
    await recordAudit(req, 'product.stock_adjusted', 'product', req.params.id, { adjustment: input.adjustment })
    res.json(result.rows[0])
  })

  api.delete('/products/:id', requireRoles('owner', 'admin'), async (req, res) => {
    validate(uuidSchema, req.params.id)
    const result = await pool.query(
      `UPDATE products SET archived_at=now(),updated_at=now()
       WHERE id=$1 AND organization_id=$2 AND archived_at IS NULL RETURNING id`,
      [req.params.id, req.auth.organization_id],
    )
    if (!result.rowCount) return res.status(404).json({ error: 'Product not found.' })
    await recordAudit(req, 'product.archived', 'product', req.params.id)
    res.status(204).end()
  })
}


