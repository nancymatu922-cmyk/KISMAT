import { timingSafeEqual } from 'node:crypto'
import { decimalToCents } from '../lib/money.js'
import { integrationStatus } from '../integrations.js'

export function registerIntegrationsRoutes(app, api, { pool, config }) {
  api.get('/integrations', (req, res) => {
    res.json(integrationStatus(config))
  })

  app.post('/api/integrations/mpesa/callback/:secret', async (req, res) => {
    const expected = config.mpesa.callbackSecret
    const provided = req.params.secret
    if (!expected || expected.length !== provided.length || !timingSafeEqual(Buffer.from(expected), Buffer.from(provided))) {
      return res.status(404).json({ error: 'Callback not found.' })
    }
    const callback = req.body?.Body?.stkCallback
    if (!callback?.CheckoutRequestID || !Number.isInteger(callback.ResultCode)) {
      return res.status(400).json({ error: 'Invalid M-Pesa callback.' })
    }
    const resultCode = callback.ResultCode
    const items = callback.CallbackMetadata?.Item || []
    const metadata = Object.fromEntries(items.filter((item) => item.Name).map((item) => [item.Name, item.Value]))
    const client = await pool.connect()
    try {
      await client.query('BEGIN')
      const payment = await client.query(
        `SELECT id,organization_id,invoice_id,amount,status FROM payments
         WHERE checkout_request_id=$1 FOR UPDATE`,
        [callback.CheckoutRequestID],
      )
      if (!payment.rowCount) {
        await client.query('ROLLBACK')
        return res.status(404).json({ error: 'Payment request not found.' })
      }
      if (payment.rows[0].status !== 'pending') {
        await client.query('COMMIT')
        return res.json({ ResultCode: 0, ResultDesc: 'Callback already processed.' })
      }
      const paidAmount = Number(metadata.Amount)
      const expectedAmount = Number(payment.rows[0].amount)
      const success = resultCode === 0 && Number.isFinite(paidAmount) && decimalToCents(paidAmount) === decimalToCents(expectedAmount)
      await client.query(
        `UPDATE payments SET status=$2,provider_reference=$3,metadata=metadata || $4::jsonb
         WHERE id=$1`,
        [
          payment.rows[0].id,
          success ? 'completed' : 'failed',
          metadata.MpesaReceiptNumber || null,
          JSON.stringify({ resultCode, resultDescription: callback.ResultDesc || '' }),
        ],
      )
      if (success) {
        const totals = await client.query(
          `SELECT i.total,COALESCE(sum(p.amount) FILTER (WHERE p.status='completed'),0)::numeric AS paid
           FROM invoices i LEFT JOIN payments p ON p.invoice_id=i.id
           WHERE i.id=$1 GROUP BY i.id`,
          [payment.rows[0].invoice_id],
        )
        if (decimalToCents(Number(totals.rows[0].paid)) >= decimalToCents(Number(totals.rows[0].total))) {
          await client.query(`UPDATE invoices SET status='paid',updated_at=now() WHERE id=$1`, [payment.rows[0].invoice_id])
        }
      }
      await client.query('COMMIT')
      res.json({ ResultCode: 0, ResultDesc: 'Accepted.' })
    } catch (error) {
      await client.query('ROLLBACK')
      throw error
    } finally {
      client.release()
    }
  })
}


