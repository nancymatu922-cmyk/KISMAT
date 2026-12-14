import pg from 'pg'

const { Pool } = pg

export function createPool(config) {
  const pool = new Pool({
    connectionString: config.databaseUrl,
    max: 10,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 5000,
    ssl: config.databaseSsl ? { rejectUnauthorized: true } : undefined,
  })

  pool.on('error', (error) => {
    console.error('Unexpected PostgreSQL pool error', error)
  })
  return pool
}
