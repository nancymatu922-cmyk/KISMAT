import bcrypt from 'bcryptjs'
import { rateLimit } from 'express-rate-limit'
import { z } from 'zod'
import { emailSchema, validate } from '../lib/validation.js'
import { normalizedEmail } from '../lib/money.js'
import { createCsrfToken } from '../middleware/session.js'

export function registerAuthRoutes(app, { pool, config, authenticate, setSession, clearSession }) {
  app.get('/api/auth/setup', async (req, res) => {
    const result = await pool.query('SELECT EXISTS (SELECT 1 FROM users) AS has_users')
    res.json({ setupRequired: !result.rows[0].has_users })
  })

  app.get('/api/auth/csrf', (req, res) => {
    req.session.csrfToken ||= createCsrfToken()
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
}


