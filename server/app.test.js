import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { createApp } from './app.js'

test('composes the API and serves the database health endpoint', async (t) => {
  const pool = new EventEmitter()
  pool.query = async () => ({ rows: [{ ready: 1 }], rowCount: 1 })
  const app = createApp({
    appOrigin: 'http://localhost:5173',
    businessCurrency: 'KES',
    businessTimezone: 'Africa/Nairobi',
    etimsStatus: 'requires_kra_onboarding',
    mpesa: {},
    nodeEnv: 'test',
    sessionCookieSecure: false,
    sessionSecret: 'a-test-secret-that-is-long-enough-for-sessions',
    smtp: {},
  }, pool)
  const server = app.listen(0)
  t.after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())))
  await new Promise((resolve) => server.once('listening', resolve))

  const response = await fetch(`http://127.0.0.1:${server.address().port}/api/health`)
  assert.equal(response.status, 200)
  assert.equal((await response.json()).status, 'ok')
})
