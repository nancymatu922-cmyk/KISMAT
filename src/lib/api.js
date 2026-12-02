let csrfToken

async function getCsrfToken() {
  const response = await fetch('/api/auth/csrf', { credentials: 'include' })
  const result = await response.json()
  if (!response.ok) throw new Error(result.error || 'Could not start a secure session.')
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

  const response = await fetch(`/api${path}`, {
    ...options,
    method,
    headers,
    credentials: 'include',
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  })
  if (response.status === 204) return null
  const result = await response.json().catch(() => ({}))
  if (!response.ok) {
    if (response.status === 401) csrfToken = undefined
    throw new Error(result.error || 'The request could not be completed.')
  }
  return result
}
