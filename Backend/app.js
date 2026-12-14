import { fileURLToPath } from 'node:url'
import cors from 'cors'
import express from 'express'
import session from 'express-session'
import connectPgSimple from 'connect-pg-simple'
import helmet from 'helmet'
import { databaseErrorMessage } from './lib/database-errors.js'
import { createAudit, requireAuth, requireRoles } from './middleware/auth.js'
import { clearSession, csrfGuard, setSession } from './middleware/session.js'
import { registerAuthRoutes } from './routes/auth.js'
import { registerDashboardRoutes } from './routes/dashboard.js'
import { registerCustomersRoutes } from './routes/customers.js'
import { registerProductsRoutes } from './routes/products.js'
import { registerInvoicesRoutes } from './routes/invoices.js'
import { registerExpensesRoutes } from './routes/expenses.js'
import { registerReportsRoutes } from './routes/reports.js'
import { registerSettingsRoutes } from './routes/settings.js'
import { registerUsersRoutes } from './routes/users.js'
import { registerIntegrationsRoutes } from './routes/integrations.js'

const PgSession = connectPgSimple(session)

export function createApp(config, pool) {
  const app = express()
  const authenticate = requireAuth(pool)
  const recordAudit = createAudit(pool)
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
    store: new PgSession({ pool, tableName: 'user_sessions', createTableIfMissing: true, pruneSessionInterval: 15 * 60 }),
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
    } catch (error) {
      res.status(503).json({ error: databaseErrorMessage(error) || 'PostgreSQL is unavailable. Check DATABASE_URL and start the database service.' })
    }
  })

  registerAuthRoutes(app, { pool, config, authenticate, setSession, clearSession })

  const api = express.Router()
  api.use(authenticate)
  registerDashboardRoutes(api, { pool, config })
  registerCustomersRoutes(api, { pool, recordAudit, requireRoles })
  registerProductsRoutes(api, { pool, recordAudit, requireRoles })
  registerInvoicesRoutes(api, { pool, config, recordAudit })
  registerExpensesRoutes(api, { pool, recordAudit, requireRoles })
  registerReportsRoutes(api, { pool, config })
  registerSettingsRoutes(api, { pool, config, recordAudit, requireRoles })
  registerUsersRoutes(api, { pool, recordAudit, requireRoles })
  registerIntegrationsRoutes(app, api, { pool, config })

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
    const databaseError = databaseErrorMessage(error)
    const status = databaseError ? 503 : Number.isInteger(error.status) ? error.status : 500
    res.status(status).json({
      error: databaseError || (status >= 500 ? 'The request could not be completed.' : error.message),
      ...(error.details ? { details: error.details } : {}),
    })
  })
  return app
}
