import test from 'node:test'
import assert from 'node:assert/strict'
import { loadConfig } from './config.js'

const validEnvironment = {
  DATABASE_URL: 'postgresql://localhost/ledger',
  SESSION_SECRET: 'a-private-session-secret-that-is-long-enough',
}

test('requires a database URL and sufficiently long session secret', () => {
  assert.throws(() => loadConfig({}), /DATABASE_URL, SESSION_SECRET/)
  assert.throws(
    () => loadConfig({ ...validEnvironment, SESSION_SECRET: 'short' }),
    /at least 32 characters/,
  )
})

test('accepts KES and a valid timezone, and rejects unsupported configuration', () => {
  const config = loadConfig({ ...validEnvironment, BUSINESS_TIMEZONE: 'Africa/Nairobi' })
  assert.equal(config.businessCurrency, 'KES')
  assert.equal(config.businessTimezone, 'Africa/Nairobi')
  assert.throws(
    () => loadConfig({ ...validEnvironment, BUSINESS_CURRENCY: 'USD' }),
    /must be KES/,
  )
  assert.throws(
    () => loadConfig({ ...validEnvironment, BUSINESS_TIMEZONE: 'Not/A_Timezone' }),
    /valid IANA timezone/,
  )
})
