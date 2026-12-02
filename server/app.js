import { randomBytes, timingSafeEqual } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import bcrypt from 'bcryptjs'
import cors from 'cors'
import express from 'express'
import { rateLimit } from 'express-rate-limit'
import session from 'express-session'
import connectPgSimple from 'connect-pg-simple'
import helmet from 'helmet'
import { z } from 'zod'
import { integrationStatus, requestMpesaStk, sendInvoiceEmail } from './integrations.js'

const PgSession = connectPgSimple(session)
const emailSchema = z.email().max(254)
const uuidSchema = z.uuid()
const moneySchema = z.number().finite().min(0).max(999999999999)
const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  const [year, month, day] = value.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1, day))
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
}, 'Enter a valid calendar date.')
const roles = ['admin', 'accountant', 'staff']

function validationError(error) {
  const problem = new Error('The request contains invalid fields.')
  problem.status = 400
  problem.details = error.issues.map(({ path, message }) => ({ field: path.join('.'), message }))
  return problem
}

function validate(schema, input) {
  const result = schema.safeParse(input)
  if (!result.success) throw validationError(result.error)
  return result.data
}

function setSession(req, user) {
  return new Promise((resolve, reject) => {
    req.session.regenerate((error) => {
      if (error) return reject(error)
      req.session.userId = user.id
      req.session.organizationId = user.organization_id
      req.session.save((saveError) => (saveError ? reject(saveError) : resolve()))
    })
  })
}

function clearSession(req, res) {
  return new Promise((resolve, reject) => {
    req.session.destroy((error) => {
      if (error) return reject(error)
      res.clearCookie('ledger.sid')
      resolve()
    })
  })
}

function csrfGuard(req, res, next) {
  if (req.originalUrl.startsWith('/api/integrations/mpesa/callback/')) return next()
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next()
  const expected = req.session?.csrfToken
  const provided = req.get('x-csrf-token')
  if (!expected || !provided) return res.status(403).json({ error: 'CSRF validation failed.' })
  const expectedBuffer = Buffer.from(expected)
  const providedBuffer = Buffer.from(provided)
  if (
    expectedBuffer.length !== providedBuffer.length ||
    !timingSafeEqual(expectedBuffer, providedBuffer)
  ) {
    return res.status(403).json({ error: 'CSRF validation failed.' })
  }
  next()
}

function requireAuth(pool) {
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

function requireRoles(...allowedRoles) {
  return (req, res, next) => {
    if (!allowedRoles.includes(req.auth.role)) {
      return res.status(403).json({ error: 'Your account does not have permission for this action.' })
    }
    next()
  }
}

function audit(pool) {
  return async (req, action, entityType, entityId, details = {}) => {
    await pool.query(
      `INSERT INTO audit_logs (organization_id, actor_id, action, entity_type, entity_id, details)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [req.auth.organization_id, req.auth.id, action, entityType, entityId || null, details],
    )
  }
}

function normalizedEmail(email) {
  return email.trim().toLowerCase()
}

function decimalToCents(value) {
  return Math.round(value * 100)
}

function centsToDecimal(cents) {
  return (cents / 100).toFixed(2)
}

const customerInput = z.object({
  name: z.string().trim().min(1).max(160),
  email: emailSchema.optional().or(z.literal('')),
  phone: z.string().trim().max(40).optional(),
  company: z.string().trim().max(160).optional(),
  address: z.string().trim().max(500).optional(),
})

const productInput = z.object({
  sku: z.string().trim().min(1).max(60),
  name: z.string().trim().min(1).max(160),
  description: z.string().trim().max(2000).optional(),
  quantity: z.number().int().min(0).max(100000000),
  unitPrice: moneySchema,
})

const invoiceInput = z.object({
  customerId: uuidSchema,
  dueDate: dateSchema.optional().nullable(),
  notes: z.string().trim().max(4000).optional(),
  items: z.array(z.object({
    productId: uuidSchema.optional().nullable(),
    description: z.string().trim().min(1).max(240),
    quantity: z.number().int().min(1).max(100000),
    unitPrice: moneySchema,
  })).min(1).max(100),
  tax: moneySchema.optional().default(0),
})

const expenseInput = z.object({
  description: z.string().trim().min(1).max(240),
  category: z.string().trim().min(1).max(80),
  vendor: z.string().trim().max(160).optional(),
  amount: z.number().finite().positive().max(999999999999),
  incurredOn: dateSchema.optional(),
  notes: z.string().trim().max(2000).optional(),
})

export function createApp(config, pool) {
  const app = express()
  const authenticate = requireAuth(pool)
  const recordAudit = audit(pool)
  app.disable('x-powered-by')
  app.set('trust proxy', config.nodeEnv === 'production' ? 1 : false)
  app.use(helmet())
  app.use(cors({
    origin: config.appOrigin,
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'X-CSRF-Token'],
  }))
  app.use(express.json({ limit: '1mb' }))
  app.use(session({
    name: 'ledger.sid',
    store: new PgSession({
      pool,
      tableName: 'user_sessions',
      createTableIfMissing: true,
      pruneSessionInterval: 15 * 60,
    }),
    secret: config.sessionSecret,
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      secure: config.sessionCookieSecure || config.nodeEnv === 'production',
      sameSite: 'lax',
      maxAge: 1000 * 60 * 60 * 12,
    },
  }))
  app.use('/api', csrfGuard)

  app.get('/api/health', async (req, res) => {
    try {
      await pool.query('SELECT 1')
      res.json({ status: 'ok', time: new Date().toISOString() })
    } catch {
      res.status(503).json({ error: 'PostgreSQL is unavailable. Check DATABASE_URL and start the database service.' })
    }
  })

  app.get('/api/auth/csrf', (req, res) => {
    req.session.csrfToken ||= randomBytes(32).toString('hex')
    res.json({ token: req.session.csrfToken })
  })

  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'Too many authentication attempts. Try again later.' },
  })

  app.post('/api/auth/signup', authLimiter, async (req, res) => {
    const input = validate(z.object({
      email: emailSchema,
      password: z.string().min(12).max(128),
      name: z.string().trim().min(1).max(120),
      organizationName: z.string().trim().min(2).max(160),
    }), req.body)
    const client = await pool.connect()
    let committed = false
    try {
      await client.query('BEGIN')
      const passwordHash = await bcrypt.hash(input.password, 12)
      const user = await client.query(
        `INSERT INTO users (email, password_hash, display_name)
         VALUES ($1, $2, $3) RETURNING id, email, display_name`,
        [normalizedEmail(input.email), passwordHash, input.name],
      )
      const organization = await client.query(
        `INSERT INTO organizations (name) VALUES ($1) RETURNING id, name`,
        [input.organizationName],
      )
      await client.query(
        `INSERT INTO organization_members (organization_id, user_id, role) VALUES ($1, $2, 'owner')`,
        [organization.rows[0].id, user.rows[0].id],
      )
      await client.query(
        `INSERT INTO business_settings (organization_id, timezone, currency) VALUES ($1, $2, $3)`,
        [organization.rows[0].id, config.businessTimezone, config.businessCurrency],
      )
      await client.query('COMMIT')
      committed = true
      const sessionUser = { ...user.rows[0], organization_id: organization.rows[0].id }
      await setSession(req, sessionUser)
      res.status(201).json({
        user: { ...user.rows[0], role: 'owner' },
        organization: organization.rows[0],
      })
    } catch (error) {
      if (!committed) await client.query('ROLLBACK')
      if (error.code === '23505') {
        return res.status(409).json({ error: 'An account already exists for that email address.' })
      }
      throw error
    } finally {
      client.release()
    }
  })

  app.post('/api/auth/login', authLimiter, async (req, res) => {
    const input = validate(z.object({
      email: emailSchema,
      password: z.string().min(1).max(128),
    }), req.body)
    const result = await pool.query(
      `SELECT u.id, u.email, u.display_name, u.password_hash, m.organization_id, m.role, o.name AS organization_name
       FROM users u
       JOIN organization_members m ON m.user_id = u.id
       JOIN organizations o ON o.id = m.organization_id
       WHERE lower(u.email) = $1 AND u.disabled_at IS NULL
       ORDER BY CASE m.role WHEN 'owner' THEN 0 ELSE 1 END
       LIMIT 1`,
      [normalizedEmail(input.email)],
    )
    const user = result.rows[0]
    if (!user || !(await bcrypt.compare(input.password, user.password_hash))) {
      return res.status(401).json({ error: 'Email or password is incorrect.' })
    }
    await setSession(req, user)
    res.json({
      user: { id: user.id, email: user.email, name: user.display_name, role: user.role },
      organization: { id: user.organization_id, name: user.organization_name },
    })
  })

  app.post('/api/auth/logout', async (req, res) => {
    await clearSession(req, res)
    res.status(204).end()
  })

  app.get('/api/auth/me', authenticate, async (req, res) => {
    const settings = await pool.query(
      'SELECT timezone, currency FROM business_settings WHERE organization_id = $1',
      [req.auth.organization_id],
    )
    res.json({
      user: {
        id: req.auth.id,
        email: req.auth.email,
        name: req.auth.display_name,
        role: req.auth.role,
      },
      organization: { id: req.auth.organization_id, name: req.auth.organization_name },
      settings: settings.rows[0],
    })
  })

  const api = express.Router()
  api.use(authenticate)

  api.get('/dashboard', async (req, res) => {
    const organizationId = req.auth.organization_id
    const [customers, products, invoices, revenue, expenses, recentInvoices, settings] = await Promise.all([
      pool.query('SELECT count(*)::int AS count FROM customers WHERE organization_id = $1 AND archived_at IS NULL', [organizationId]),
      pool.query('SELECT count(*)::int AS count, COALESCE(sum(quantity), 0)::int AS units FROM products WHERE organization_id = $1 AND archived_at IS NULL', [organizationId]),
      pool.query(
        `SELECT count(*)::int AS outstanding_count,COALESCE(sum(balance),0)::numeric AS outstanding_total
         FROM (
           SELECT i.id,i.total-COALESCE(sum(p.amount) FILTER (WHERE p.status='completed'),0) AS balance
           FROM invoices i LEFT JOIN payments p ON p.invoice_id=i.id
           WHERE i.organization_id=$1
             AND i.status IN ('sent','overdue')
           GROUP BY i.id
         ) open_invoices WHERE balance>0`,
        [organizationId],
      ),
      pool.query(
        `SELECT COALESCE(sum(total) FILTER (WHERE status IN ('sent','paid')), 0)::numeric AS total
         FROM invoices WHERE organization_id = $1 AND issue_date >= date_trunc('month', now() AT TIME ZONE (SELECT timezone FROM business_settings WHERE organization_id=$1))::date`,
        [organizationId],
      ),
      pool.query(
        `SELECT COALESCE(sum(amount), 0)::numeric AS total
         FROM expenses WHERE organization_id = $1 AND archived_at IS NULL AND incurred_on >= date_trunc('month', now() AT TIME ZONE (SELECT timezone FROM business_settings WHERE organization_id=$1))::date`,
        [organizationId],
      ),
      pool.query(
        `SELECT i.id, i.invoice_number, i.issue_date, i.due_date,
                CASE WHEN i.status='sent' AND i.due_date<(now() AT TIME ZONE (SELECT timezone FROM business_settings WHERE organization_id=$1))::date THEN 'overdue' ELSE i.status END AS status,
                i.total-COALESCE(p.paid,0) AS balance_due,
                c.name AS customer_name
         FROM invoices i JOIN customers c ON c.id = i.customer_id
         LEFT JOIN LATERAL (SELECT sum(amount) AS paid FROM payments WHERE invoice_id=i.id AND status='completed') p ON true
         WHERE i.organization_id = $1 ORDER BY i.created_at DESC LIMIT 6`,
        [organizationId],
      ),
      pool.query('SELECT timezone, currency FROM business_settings WHERE organization_id = $1', [organizationId]),
    ])
    res.json({
      asOf: new Date().toISOString(),
      currency: settings.rows[0]?.currency || 'KES',
      timezone: settings.rows[0]?.timezone || config.businessTimezone,
      stats: {
        customers: customers.rows[0].count,
        products: products.rows[0].count,
        stockUnits: products.rows[0].units,
        outstandingInvoices: invoices.rows[0].outstanding_count,
        outstandingAmount: invoices.rows[0].outstanding_total,
        monthlyRevenue: revenue.rows[0].total,
        monthlyExpenses: expenses.rows[0].total,
      },
      recentInvoices: recentInvoices.rows,
    })
  })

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

  api.get('/reports/summary', async (req, res) => {
    const from = req.query.from ? validate(dateSchema, req.query.from) : null
    const to = req.query.to ? validate(dateSchema, req.query.to) : null
    if (from && to && from > to) return res.status(400).json({ error: 'The start date must be before the end date.' })
    const [revenue, expenses, invoiceStatuses] = await Promise.all([
      pool.query(
        `SELECT COALESCE(sum(total),0)::numeric AS total,count(*)::int AS count
         FROM invoices WHERE organization_id=$1 AND status IN ('sent','paid')
         AND ($2::date IS NULL OR issue_date >= $2)
         AND ($3::date IS NULL OR issue_date <= $3)`,
        [req.auth.organization_id, from, to],
      ),
      pool.query(
        `SELECT COALESCE(sum(amount),0)::numeric AS total,count(*)::int AS count
         FROM expenses WHERE organization_id=$1 AND archived_at IS NULL
         AND ($2::date IS NULL OR incurred_on >= $2)
         AND ($3::date IS NULL OR incurred_on <= $3)`,
        [req.auth.organization_id, from, to],
      ),
      pool.query(
        `SELECT CASE WHEN i.status='sent' AND i.due_date<(now() AT TIME ZONE (SELECT timezone FROM business_settings WHERE organization_id=$1))::date THEN 'overdue' ELSE i.status END AS status,
                count(*)::int AS count,
                COALESCE(sum(CASE WHEN i.status IN ('sent','overdue') THEN i.total-COALESCE(p.paid,0) ELSE i.total END),0)::numeric AS amount
         FROM invoices i
         LEFT JOIN LATERAL (SELECT sum(amount) AS paid FROM payments WHERE invoice_id=i.id AND status='completed') p ON true
         WHERE i.organization_id=$1
         GROUP BY CASE WHEN i.status='sent' AND i.due_date<(now() AT TIME ZONE (SELECT timezone FROM business_settings WHERE organization_id=$1))::date THEN 'overdue' ELSE i.status END
         ORDER BY status`,
        [req.auth.organization_id],
      ),
    ])
    res.json({
      from,
      to,
      currency: config.businessCurrency,
      revenue: revenue.rows[0],
      expenses: expenses.rows[0],
      net: (Number(revenue.rows[0].total) - Number(expenses.rows[0].total)).toFixed(2),
      invoiceStatuses: invoiceStatuses.rows,
    })
  })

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

  app.use('/api', api)
  app.use('/api', (req, res) => res.status(404).json({ error: 'API route not found.' }))

  if (config.nodeEnv === 'production') {
    const distPath = fileURLToPath(new URL('../dist', import.meta.url))
    app.use(express.static(distPath))
    app.get('*path', (req, res) => res.sendFile(fileURLToPath(new URL('../dist/index.html', import.meta.url))))
  }

  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error)
    const safePath = req.path.replace(/(\/api\/integrations\/mpesa\/callback\/)[^/]+/, '$1[redacted]')
    console.error('Request failed', {
      method: req.method,
      path: safePath,
      error: error.message,
    })
    const status = Number.isInteger(error.status) ? error.status : 500
    res.status(status).json({
      error: status >= 500 ? 'The request could not be completed.' : error.message,
      ...(error.details ? { details: error.details } : {}),
    })
  })

  return app
}
