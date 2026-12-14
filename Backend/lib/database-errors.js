export function databaseErrorMessage(error) {
  if (error?.code === '28P01' || error?.code === '28000') {
    return 'Database authentication failed. Check the PostgreSQL username and password in DATABASE_URL.'
  }
  if (error?.code === '3D000') {
    return 'The configured PostgreSQL database does not exist. Create it, then run npm run db:migrate.'
  }
  if (error?.code === 'ECONNREFUSED' || error?.code === 'ETIMEDOUT' || error?.code?.startsWith('08')) {
    return 'PostgreSQL is unavailable. Start the database service and check DATABASE_URL.'
  }
  return null
}
