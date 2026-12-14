import { randomBytes, timingSafeEqual } from 'node:crypto'

export function setSession(req, user) {
  return new Promise((resolve, reject) => {
    req.session.regenerate((error) => {
      if (error) return reject(error)
      req.session.userId = user.id
      req.session.organizationId = user.organization_id
      req.session.save((saveError) => (saveError ? reject(saveError) : resolve()))
    })
  })
}

export function clearSession(req, res) {
  return new Promise((resolve, reject) => {
    req.session.destroy((error) => {
      if (error) return reject(error)
      res.clearCookie('ledger.sid')
      resolve()
    })
  })
}

export function csrfGuard(req, res, next) {
  if (req.originalUrl.startsWith('/api/integrations/mpesa/callback/')) return next()
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next()
  const expected = req.session?.csrfToken
  const provided = req.get('x-csrf-token')
  if (!expected || !provided) return res.status(403).json({ error: 'CSRF validation failed.' })
  const expectedBuffer = Buffer.from(expected)
  const providedBuffer = Buffer.from(provided)
  if (expectedBuffer.length !== providedBuffer.length || !timingSafeEqual(expectedBuffer, providedBuffer)) {
    return res.status(403).json({ error: 'CSRF validation failed.' })
  }
  next()
}

export function createCsrfToken() {
  return randomBytes(32).toString('hex')
}
