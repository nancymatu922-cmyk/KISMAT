let csrfToken

async function getCsrfToken() {
  let response
  try {
    response = await fetch('/api/auth/csrf', { credentials: 'include' })
  } catch {
    throw new Error('The API is unreachable. Start the API service and check its PostgreSQL connection.')
  }
  const isJson = response.headers.get('content-type')?.includes('application/json')
  const result = isJson ? await response.json().catch(() => ({})) : {}
  if (!response.ok) {
    if (response.status >= 500) {
      try {
        const health = await fetch('/api/health', { credentials: 'include' })
        const status = await health.json().catch(() => ({}))
        if (status.error) throw new Error(status.error)
      } catch (healthError) {
        if (healthError instanceof Error && healthError.message !== 'Failed to fetch') throw healthError
      }
    }
    if (response.status >= 500 && !isJson) {
      throw new Error('The API is unavailable. Configure DATABASE_URL and SESSION_SECRET in .env, start PostgreSQL, then run npm run db:migrate.')
    }
    throw new Error(result.error || 'Could not start a secure session.')
  }
  csrfToken = result.token
  return csrfToken
}

export async function api(path, options = {}) {
  const method = options.method || 'GET'
  const headers = { Accept: 'application/json', ...options.headers }
  if (options.body !== undefined) headers['Content-Type'] = 'application/json'
  if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) {
    headers['X-CSRF-Token'] = await getCsrfToken()
  }

  let response
  try {
    response = await fetch(`/api${path}`, {
      ...options,
      method,
      headers,
      credentials: 'include',
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    })
  } catch {
    throw new Error('The API is unreachable. Start the API service and check its PostgreSQL connection.')
  }
  if (response.status === 204) return null
  const isJson = response.headers.get('content-type')?.includes('application/json')
  const result = isJson ? await response.json().catch(() => ({})) : {}
  if (!response.ok) {
    if (response.status === 401) csrfToken = undefined
    if (response.status >= 500 && path !== '/health') {
      try {
        const health = await fetch('/api/health', { credentials: 'include' })
        if (health.status === 503) {
          const status = await health.json().catch(() => ({}))
          if (status.error) throw new Error(status.error)
        }
      } catch (healthError) {
        if (healthError instanceof Error && healthError.message !== 'Failed to fetch') throw healthError
      }
    }
    if (response.status >= 500 && !isJson) {
      throw new Error('The API is unavailable. Configure DATABASE_URL and SESSION_SECRET in .env, start PostgreSQL, then run npm run db:migrate.')
    }
    const error = new Error(result.error || 'The request could not be completed.')
    error.details = result.details
    throw error
  }
  return result
}
