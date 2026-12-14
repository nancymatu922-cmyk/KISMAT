import { z } from 'zod'
import { validate } from '../lib/validation.js'

export function registerSettingsRoutes(api, { pool, config, recordAudit, requireRoles }) {
  api.get('/settings', async (req, res) => {
    const result = await pool.query(
      `SELECT o.name,s.timezone,s.currency,s.tax_number,s.business_phone,s.business_address
       FROM organizations o JOIN business_settings s ON s.organization_id=o.id
       WHERE o.id=$1`,
      [req.auth.organization_id],
    )
    res.json(result.rows[0])
  })

  api.patch('/settings', requireRoles('owner', 'admin'), async (req, res) => {
    const input = validate(z.object({
      name: z.string().trim().min(2).max(160),
      timezone: z.string().trim().min(1).max(100),
      taxNumber: z.string().trim().max(80).optional(),
      businessPhone: z.string().trim().max(40).optional(),
      businessAddress: z.string().trim().max(500).optional(),
    }), req.body)
    try {
      new Intl.DateTimeFormat('en', { timeZone: input.timezone })
    } catch {
      return res.status(400).json({ error: 'Choose a valid IANA timezone.' })
    }
    const client = await pool.connect()
    try {
      await client.query('BEGIN')
      await client.query('UPDATE organizations SET name=$2 WHERE id=$1', [req.auth.organization_id, input.name])
      await client.query(
        `UPDATE business_settings SET timezone=$2,tax_number=NULLIF($3,''),business_phone=NULLIF($4,''),
         business_address=NULLIF($5,''),updated_at=now() WHERE organization_id=$1`,
        [req.auth.organization_id, input.timezone, input.taxNumber || '', input.businessPhone || '', input.businessAddress || ''],
      )
      await client.query('COMMIT')
      await recordAudit(req, 'settings.updated', 'organization', req.auth.organization_id)
      res.json({
        name: input.name,
        timezone: input.timezone,
        currency: config.businessCurrency,
        tax_number: input.taxNumber || null,
        business_phone: input.businessPhone || null,
        business_address: input.businessAddress || null,
      })
    } catch (error) {
      await client.query('ROLLBACK')
      throw error
    } finally {
      client.release()
    }
  })
}


