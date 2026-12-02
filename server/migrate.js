import 'dotenv/config'
import { readFile } from 'node:fs/promises'
import { loadConfig } from './config.js'
import { createPool } from './db.js'

const pool = createPool(loadConfig())
const schema = await readFile(new URL('./schema.sql', import.meta.url), 'utf8')
const client = await pool.connect()

try {
  await client.query('BEGIN')
  await client.query(schema)
  await client.query(
    `INSERT INTO schema_migrations(version) VALUES ($1) ON CONFLICT (version) DO NOTHING`,
    ['001_initial_schema'],
  )
  await client.query('COMMIT')
  console.info('Database schema is up to date.')
} catch (error) {
  await client.query('ROLLBACK')
  console.error('Database migration failed', error)
  process.exitCode = 1
} finally {
  client.release()
  await pool.end()
}
