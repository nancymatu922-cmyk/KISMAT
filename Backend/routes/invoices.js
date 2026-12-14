import { z } from 'zod'
import { invoiceInput, uuidSchema, validate } from '../lib/validation.js'
import { centsToDecimal, decimalToCents } from '../lib/money.js'
import { integrationStatus, requestMpesaStk, sendInvoiceEmail } from '../integrations.js'

export function registerInvoicesRoutes(api, { pool, config, recordAudit }) {
  api.get('/invoices', async (req, res) => {
    const result = await pool.query(
      `SELECT i.id,i.invoice_number,i.issue_date,i.due_date,
              CASE WHEN i.status='sent' AND i.due_date<(now() AT TIME ZONE (SELECT timezone FROM business_settings WHERE organization_id=$1))::date THEN 'overdue' ELSE i.status END AS status,
              i.subtotal,i.tax,i.total,i.total-COALESCE(p.paid,0) AS balance_due,
              c.id AS customer_id,c.name AS customer_name,c.email AS customer_email
       FROM invoices i JOIN customers c ON c.id=i.customer_id
       LEFT JOIN LATERAL (SELECT sum(amount) AS paid FROM payments WHERE invoice_id=i.id AND status='completed') p ON true
       WHERE i.organization_id=$1 ORDER BY i.created_at DESC`,
      [req.auth.organization_id],
    )
    res.json(result.rows)
  })

  api.post('/invoices', async (req, res) => {
    const input = validate(invoiceInput, req.body)
    const organizationId = req.auth.organization_id
    const client = await pool.connect()
    try {
      await client.query('BEGIN')
      const customer = await client.query(
        `SELECT id FROM customers WHERE id=$1 AND organization_id=$2 AND archived_at IS NULL`,
        [input.customerId, organizationId],
      )
      if (!customer.rowCount) {
        await client.query('ROLLBACK')
        return res.status(400).json({ error: 'Select an active customer in this workspace.' })
      }
      let subtotalCents = 0
      const preparedItems = input.items.map((item) => {
        const lineTotalCents = decimalToCents(item.unitPrice) * item.quantity
        subtotalCents += lineTotalCents
        return { ...item, lineTotal: centsToDecimal(lineTotalCents) }
      })
      const taxCents = decimalToCents(input.tax)
      const invoice = await client.query(
        `INSERT INTO invoices (organization_id,customer_id,invoice_number,issue_date,due_date,subtotal,tax,total,notes)
         VALUES ($1,$2,'INV-' || upper(substr(replace(gen_random_uuid()::text,'-',''),1,8)),(now() AT TIME ZONE (SELECT timezone FROM business_settings WHERE organization_id=$1))::date,$3,$4,$5,$6,NULLIF($7,''))
         RETURNING *`,
        [
          organizationId, input.customerId, input.dueDate || null, centsToDecimal(subtotalCents),
          centsToDecimal(taxCents), centsToDecimal(subtotalCents + taxCents), input.notes || '',
        ],
      )
      for (const item of preparedItems) {
        if (item.productId) {
          const product = await client.query(
            `SELECT id FROM products WHERE id=$1 AND organization_id=$2 AND archived_at IS NULL`,
            [item.productId, organizationId],
          )
          if (!product.rowCount) {
            await client.query('ROLLBACK')
            return res.status(400).json({ error: 'An invoice item references a product outside this workspace.' })
          }
        }
        await client.query(
          `INSERT INTO invoice_items (invoice_id,product_id,description,quantity,unit_price,line_total)
           VALUES ($1,$2,$3,$4,$5,$6)`,
          [invoice.rows[0].id, item.productId || null, item.description, item.quantity, item.unitPrice, item.lineTotal],
        )
      }
      await client.query('COMMIT')
      await recordAudit(req, 'invoice.created', 'invoice', invoice.rows[0].id)
      res.status(201).json(invoice.rows[0])
    } catch (error) {
      await client.query('ROLLBACK')
      throw error
    } finally {
      client.release()
    }
  })

  api.get('/invoices/:id', async (req, res) => {
    validate(uuidSchema, req.params.id)
    const invoice = await pool.query(
      `SELECT i.*,
              CASE WHEN i.status='sent' AND i.due_date<(now() AT TIME ZONE (SELECT timezone FROM business_settings WHERE organization_id=$2))::date THEN 'overdue' ELSE i.status END AS display_status,
              i.total-COALESCE(p.paid,0) AS balance_due,
              c.name AS customer_name,c.email AS customer_email,c.address AS customer_address
       FROM invoices i JOIN customers c ON c.id=i.customer_id
       LEFT JOIN LATERAL (SELECT sum(amount) AS paid FROM payments WHERE invoice_id=i.id AND status='completed') p ON true
       WHERE i.id=$1 AND i.organization_id=$2`,
      [req.params.id, req.auth.organization_id],
    )
    if (!invoice.rowCount) return res.status(404).json({ error: 'Invoice not found.' })
    const [items, payments] = await Promise.all([
      pool.query('SELECT * FROM invoice_items WHERE invoice_id=$1 ORDER BY id', [req.params.id]),
      pool.query(
        `SELECT id,provider,provider_reference,amount,status,created_at
         FROM payments WHERE invoice_id=$1 AND organization_id=$2 ORDER BY created_at DESC`,
        [req.params.id, req.auth.organization_id],
      ),
    ])
    res.json({ ...invoice.rows[0], items: items.rows, payments: payments.rows })
  })

  api.patch('/invoices/:id/status', async (req, res) => {
    validate(uuidSchema, req.params.id)
    const input = validate(z.object({ status: z.enum(['sent', 'cancelled']) }), req.body)
    const client = await pool.connect()
    try {
      await client.query('BEGIN')
      const current = await client.query(
        `SELECT id,invoice_number,status,total FROM invoices
         WHERE id=$1 AND organization_id=$2 FOR UPDATE`,
        [req.params.id, req.auth.organization_id],
      )
      if (!current.rowCount || !['draft','sent'].includes(current.rows[0].status) ||
        (input.status === 'cancelled' && current.rows[0].status === 'cancelled')) {
        await client.query('ROLLBACK')
        return res.status(409).json({ error: 'Invoice cannot be found or moved to that status.' })
      }
      if (input.status === 'cancelled') {
        const payments = await client.query(
          `SELECT count(*)::int AS count FROM payments
           WHERE invoice_id=$1 AND status IN ('pending','completed')`,
          [req.params.id],
        )
        if (payments.rows[0].count > 0) {
          await client.query('ROLLBACK')
          return res.status(409).json({ error: 'An invoice with pending or completed payments cannot be cancelled.' })
        }
      }

      const items = await client.query(
        `SELECT ii.product_id,ii.quantity,p.name,p.quantity AS available
         FROM invoice_items ii JOIN products p ON p.id=ii.product_id
         WHERE ii.invoice_id=$1 FOR UPDATE OF p`,
        [req.params.id],
      )
      if (current.rows[0].status === 'draft' && input.status === 'sent') {
        for (const item of items.rows) {
          if (item.available < item.quantity) {
            await client.query('ROLLBACK')
            return res.status(409).json({ error: `Not enough stock for ${item.name}.` })
          }
          await client.query('UPDATE products SET quantity=quantity-$2,updated_at=now() WHERE id=$1', [item.product_id, item.quantity])
        }
      } else if (current.rows[0].status === 'sent' && input.status === 'cancelled') {
        for (const item of items.rows) {
          await client.query('UPDATE products SET quantity=quantity+$2,updated_at=now() WHERE id=$1', [item.product_id, item.quantity])
        }
      }

      const result = await client.query(
        `UPDATE invoices SET status=$2,updated_at=now() WHERE id=$1
         RETURNING id,invoice_number,status,total`,
        [req.params.id, input.status],
      )
      await client.query('COMMIT')
      await recordAudit(req, 'invoice.status_changed', 'invoice', req.params.id, { status: input.status })
      res.json(result.rows[0])
    } catch (error) {
      await client.query('ROLLBACK')
      throw error
    } finally {
      client.release()
    }
  })

  api.post('/invoices/:id/payments', async (req, res) => {
    validate(uuidSchema, req.params.id)
    const input = validate(z.object({
      amount: z.number().finite().positive().max(999999999999),
      reference: z.string().trim().max(120).optional(),
    }), req.body)
    const client = await pool.connect()
    try {
      await client.query('BEGIN')
      const invoice = await client.query(
        `SELECT id,total,status FROM invoices
         WHERE id=$1 AND organization_id=$2 FOR UPDATE`,
        [req.params.id, req.auth.organization_id],
      )
      if (!invoice.rowCount || !['sent', 'overdue'].includes(invoice.rows[0].status)) {
        await client.query('ROLLBACK')
        return res.status(409).json({ error: 'Only sent invoices can receive payments.' })
      }
      const pending = await client.query(
        `SELECT count(*)::int AS count FROM payments
         WHERE invoice_id=$1 AND status='pending'`,
        [req.params.id],
      )
      if (pending.rows[0].count > 0) {
        await client.query('ROLLBACK')
        return res.status(409).json({ error: 'A payment request is pending for this invoice.' })
      }
      const paid = await client.query(
        `SELECT COALESCE(sum(amount),0)::numeric AS total FROM payments
         WHERE invoice_id=$1 AND organization_id=$2 AND status='completed'`,
        [req.params.id, req.auth.organization_id],
      )
      const balanceCents = decimalToCents(Number(invoice.rows[0].total)) - decimalToCents(Number(paid.rows[0].total))
      const amountCents = decimalToCents(input.amount)
      if (amountCents > balanceCents) {
        await client.query('ROLLBACK')
        return res.status(400).json({ error: 'Payment exceeds the invoice balance.' })
      }
      const payment = await client.query(
        `INSERT INTO payments (organization_id,invoice_id,provider,provider_reference,amount,status)
         VALUES ($1,$2,'manual',NULLIF($3,''),$4,'completed') RETURNING id,amount,status,created_at`,
        [req.auth.organization_id, req.params.id, input.reference || '', centsToDecimal(amountCents)],
      )
      if (amountCents === balanceCents) {
        await client.query(`UPDATE invoices SET status='paid',updated_at=now() WHERE id=$1`, [req.params.id])
      }
      await client.query('COMMIT')
      await recordAudit(req, 'payment.recorded', 'invoice', req.params.id, { paymentId: payment.rows[0].id })
      res.status(201).json(payment.rows[0])
    } catch (error) {
      await client.query('ROLLBACK')
      throw error
    } finally {
      client.release()
    }
  })

  api.post('/invoices/:id/email', async (req, res) => {
    validate(uuidSchema, req.params.id)
    const invoiceResult = await pool.query(
      `SELECT i.*,c.name AS customer_name,c.email AS customer_email,o.name AS business_name
       FROM invoices i JOIN customers c ON c.id=i.customer_id
       JOIN organizations o ON o.id=i.organization_id
       WHERE i.id=$1 AND i.organization_id=$2`,
      [req.params.id, req.auth.organization_id],
    )
    if (!invoiceResult.rowCount) return res.status(404).json({ error: 'Invoice not found.' })
    const invoice = invoiceResult.rows[0]
    if (!invoice.customer_email) return res.status(400).json({ error: 'Add an email address to the customer first.' })
    const items = await pool.query('SELECT description,quantity,line_total FROM invoice_items WHERE invoice_id=$1', [req.params.id])
    await sendInvoiceEmail(config, {
      recipient: invoice.customer_email,
      invoice,
      items: items.rows,
      businessName: invoice.business_name,
    })
    await recordAudit(req, 'invoice.emailed', 'invoice', req.params.id)
    res.status(202).json({ sentTo: invoice.customer_email })
  })

  api.post('/invoices/:id/mpesa', async (req, res) => {
    validate(uuidSchema, req.params.id)
    const input = validate(z.object({
      phone: z.string().trim().min(9).max(16),
    }), req.body)
    const status = integrationStatus(config).find((item) => item.id === 'mpesa')
    if (status.status !== 'ready') {
      return res.status(503).json({ error: 'M-Pesa is not configured for this deployment.' })
    }

    const digits = input.phone.replace(/\D/g, '')
    const phone = digits.startsWith('254') ? digits : digits.startsWith('0') ? `254${digits.slice(1)}` : `254${digits}`
    if (!/^254(?:7|1)\d{8}$/.test(phone)) {
      return res.status(400).json({ error: 'Enter a valid Kenyan mobile number.' })
    }

    const client = await pool.connect()
    let invoice
    let balanceCents
    let pendingPayment
    try {
      await client.query('BEGIN')
      const invoiceResult = await client.query(
        `SELECT i.id,i.invoice_number,i.total,i.status
         FROM invoices i WHERE i.id=$1 AND i.organization_id=$2 FOR UPDATE`,
        [req.params.id, req.auth.organization_id],
      )
      if (!invoiceResult.rowCount || !['sent', 'overdue'].includes(invoiceResult.rows[0].status)) {
        await client.query('ROLLBACK')
        return res.status(409).json({ error: 'Only sent invoices can receive M-Pesa payments.' })
      }
      invoice = invoiceResult.rows[0]
      const payments = await client.query(
        `SELECT COALESCE(sum(amount) FILTER (WHERE status='completed'),0)::numeric AS paid,
                count(*) FILTER (WHERE status='pending' AND created_at > now() - interval '2 minutes')::int AS recent_pending
         FROM payments WHERE invoice_id=$1 AND organization_id=$2`,
        [invoice.id, req.auth.organization_id],
      )
      balanceCents = decimalToCents(Number(invoice.total)) - decimalToCents(Number(payments.rows[0].paid))
      if (balanceCents <= 0) {
        await client.query('ROLLBACK')
        return res.status(409).json({ error: 'This invoice has no remaining balance.' })
      }
      if (balanceCents % 100 !== 0) {
        await client.query('ROLLBACK')
        return res.status(400).json({ error: 'M-Pesa STK amounts must be whole Kenyan shillings.' })
      }
      if (payments.rows[0].recent_pending) {
        await client.query('ROLLBACK')
        return res.status(409).json({ error: 'An M-Pesa request is already pending for this invoice.' })
      }
      const reservation = await client.query(
        `INSERT INTO payments (organization_id,invoice_id,provider,amount,status,metadata)
         VALUES ($1,$2,'mpesa',$3,'pending',$4)
         RETURNING id,amount,status,created_at`,
        [req.auth.organization_id, invoice.id, centsToDecimal(balanceCents), { phone: `${phone.slice(0, 6)}••••••` }],
      )
      pendingPayment = reservation.rows[0]
      await client.query('COMMIT')
    } catch (error) {
      await client.query('ROLLBACK')
      throw error
    } finally {
      client.release()
    }

    let response
    try {
      response = await requestMpesaStk(config, {
        phone,
        amount: balanceCents / 100,
        reference: invoice.invoice_number,
        description: `Invoice ${invoice.invoice_number}`,
      })
    } catch (error) {
      console.error('M-Pesa request failed', { invoiceId: invoice.id, error: error.message })
      await pool.query(
        `UPDATE payments SET status='failed',metadata=metadata || $2::jsonb WHERE id=$1 AND status='pending'`,
        [pendingPayment.id, JSON.stringify({ requestError: error.message })],
      )
      return res.status(502).json({ error: error.message })
    }
    const payment = await pool.query(
      `UPDATE payments SET checkout_request_id=$2,
       metadata=metadata || $3::jsonb WHERE id=$1
       RETURNING id,amount,status,created_at`,
      [pendingPayment.id, response.checkoutRequestId, JSON.stringify({ merchantRequestId: response.merchantRequestId })],
    )
    await recordAudit(req, 'mpesa.stk_requested', 'invoice', invoice.id, { paymentId: payment.rows[0].id })
    res.status(202).json({ payment: payment.rows[0], message: response.customerMessage || 'Check the phone to complete payment.' })
  })
}


