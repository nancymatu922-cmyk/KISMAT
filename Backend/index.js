import 'dotenv/config'
import { loadConfig } from './config.js'
import { createPool } from './db.js'
import { createApp } from './app.js'

let config
try {
  config = loadConfig()
} catch (error) {
  console.error(error.message)
  process.exit(1)
}

const pool = createPool(config)
const app = createApp(config, pool)
const server = app.listen(config.port, () => {
  console.info(`Ledger API listening on port ${config.port}`)
})

async function shutdown(signal) {
  console.info(`${signal} received; shutting down.`)
  server.close(async (error) => {
    if (error) {
      console.error('HTTP server shutdown failed', error)
      process.exitCode = 1
    }
    await pool.end()
    process.exit()
  })
}

process.on('SIGINT', () => shutdown('SIGINT'))
process.on('SIGTERM', () => shutdown('SIGTERM'))
