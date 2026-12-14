import { useCallback, useEffect, useState } from 'react'
import { api } from './lib/api.js'
import { BuildingIcon } from './components/Icon.jsx'
import AuthScreen from './features/auth/AuthScreen.jsx'
import Workspace from './features/workspace/Workspace.jsx'
import './App.css'

export default function App() {
  const [user, setUser] = useState(null)
  const [organization, setOrganization] = useState(null)
  const [settings, setSettings] = useState(null)
  const [booting, setBooting] = useState(true)
  const [serviceError, setServiceError] = useState('')

  const loadIdentity = useCallback(async () => {
    try {
      const identity = await api('/auth/me')
      setUser(identity.user)
      setOrganization(identity.organization)
      setSettings(identity.settings)
      setServiceError('')
    } catch (error) {
      if (error.message === 'Sign in to continue.' || error.message.includes('session')) {
        setUser(null); setOrganization(null); setSettings(null); setServiceError('')
      } else {
        setServiceError(error.message)
      }
    } finally {
      setBooting(false)
    }
  }, [])

  useEffect(() => { queueMicrotask(loadIdentity) }, [loadIdentity])

  if (booting) return <main className="screen-state"><div className="spinner" /><p>Connecting to your workspace…</p></main>
  if (serviceError && !user) return <main className="screen-state"><div className="brand-icon"><BuildingIcon /></div><h1>Workspace unavailable</h1><p>{serviceError}</p><button className="primary-button" onClick={() => { setBooting(true); loadIdentity() }}>Retry connection</button></main>
  if (!user) return <AuthScreen onAuthenticated={loadIdentity} />
  async function completeSignOut() {
    await api('/auth/logout', { method: 'POST' })
    setUser(null)
  }

  return <Workspace user={user} organization={organization} settings={settings} onSignOut={completeSignOut} refreshIdentity={loadIdentity} />
}
