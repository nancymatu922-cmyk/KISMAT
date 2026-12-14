import { useEffect, useState } from 'react'
import { api } from '../../lib/api.js'
import { BuildingIcon, Icon } from '../../components/Icon.jsx'
import { TextField } from '../../components/FormFields.jsx'

export default function AuthScreen({ onAuthenticated }) {
  const [creating, setCreating] = useState(null)
  const [form, setForm] = useState({ email: '', password: '', name: '', organizationName: '' })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const update = (key) => (value) => setForm((current) => ({ ...current, [key]: value }))

  useEffect(() => {
    queueMicrotask(async () => {
      try {
        const setup = await api('/auth/setup')
        setCreating(setup.setupRequired)
      } catch (requestError) {
        setCreating(false)
        setError(requestError.message)
      }
    })
  }, [])

  async function submit(event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      await api(creating ? '/auth/signup' : '/auth/login', {
        method: 'POST',
        body: creating
          ? { ...form, email: form.email.trim(), name: form.name.trim(), organizationName: form.organizationName.trim() }
          : { email: form.email.trim(), password: form.password },
      })
      onAuthenticated()
    } catch (requestError) {
      const fieldErrors = requestError.details?.map(({ field, message }) => `${field}: ${message}`).join(' ')
      setError(fieldErrors || requestError.message)
    } finally {
      setBusy(false)
    }
  }

  if (creating === null) {
    return <main className="screen-state"><div className="spinner" /><p>Checking workspace setup…</p></main>
  }

  return (
    <main className="auth-page">
      <section className="auth-card">
        <div className="brand-icon"><BuildingIcon /></div>
        <p className="eyebrow">LEDGER &amp; CO.</p>
        <h1>{creating ? 'Set up your workspace' : 'Welcome back'}</h1>
        <p className="auth-subtitle">{creating ? 'Create your owner account to get started.' : 'Sign in to your business workspace.'}</p>
        {error && <div className="alert error" role="alert">{error}</div>}
        <form onSubmit={submit} className="form-stack">
          {creating && <>
            <TextField label="Your name" value={form.name} onChange={update('name')} required maxLength={120} autoComplete="name" />
            <TextField label="Business name" value={form.organizationName} onChange={update('organizationName')} required minLength={2} maxLength={160} />
          </>}
          <TextField label="Email address" type="email" value={form.email} onChange={update('email')} required maxLength={254} autoComplete="email" />
          <TextField label="Password" type="password" value={form.password} onChange={update('password')} required minLength={creating ? 12 : undefined} maxLength={128} autoComplete={creating ? 'new-password' : 'current-password'} placeholder={creating ? '12 to 128 characters' : ''} />
          <button className="primary-button full-width" type="submit" disabled={busy}>{busy ? 'Please wait…' : creating ? 'Create workspace' : 'Sign in'} <Icon name="arrow" size={16} /></button>
        </form>
        <p className="auth-switch">{creating ? 'Already have a workspace?' : 'New to Ledger & Co.?'} <button onClick={() => { setCreating(!creating); setError('') }}>{creating ? 'Sign in' : 'Create an account'}</button></p>
        <p className="auth-security">Secure sign-in · Your business data stays private to your workspace</p>
      </section>
    </main>
  )
}


