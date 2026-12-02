import test from 'node:test'
import assert from 'node:assert/strict'
import { darajaTimestamp, integrationStatus } from './integrations.js'

test('formats Daraja timestamps in East Africa Time', () => {
  assert.equal(darajaTimestamp(new Date('2025-01-01T00:00:00.000Z')), '20250101030000')
})

test('reports integrations as unconfigured until credentials are provided', () => {
  const statuses = integrationStatus({
    smtp: {},
    mpesa: {},
    etimsStatus: 'requires_kra_onboarding',
  })
  assert.deepEqual(statuses.map(({ status }) => status), [
    'not_configured',
    'not_configured',
    'requires_kra_onboarding',
  ])
})
