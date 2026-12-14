import { useState } from 'react'
import { api } from '../../lib/api.js'
import { PageHeader } from '../../components/Content.jsx'
import { TextField, SelectField } from '../../components/FormFields.jsx'
import { timezones } from '../../lib/format.js'

export default function SettingsPage({ settings, refresh }) {
    const [form, setForm] = useState({ name: settings.name, timezone: settings.timezone, taxNumber: settings.tax_number || '', businessPhone: settings.business_phone || '', businessAddress: settings.business_address || '' })
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const set = (key) => (event) => setForm((current) => ({ ...current, [key]: event.target.value }))
  async function submit(event) {
    event.preventDefault()
    setSaving(true); setMessage(''); setError('')
    try {
      await api('/settings', { method: 'PATCH', body: form })
      setMessage('Business settings saved.')
      await refresh()
    } catch (requestError) { setError(requestError.message) }
    finally { setSaving(false) }
  }
  return <><PageHeader title="Business settings" description="Manage the business details and timezone used across your workspace." /><section className="panel form-panel"><form className="form-stack" onSubmit={submit}>
    <TextField label="Business name" value={form.name} onChange={set('name')} required />
    <div className="field-row"><SelectField label="Business timezone" value={form.timezone} onChange={(value) => setForm((current) => ({ ...current, timezone: value }))}>{!timezones.includes(form.timezone) && <option value={form.timezone}>{form.timezone}</option>}{timezones.map((timezone) => <option value={timezone} key={timezone}>{timezone.replaceAll('_', ' ')}</option>)}</SelectField><TextField label="Currency" value={settings.currency} disabled onChange={() => {}} /></div>
    <TextField label="KRA PIN / tax identifier" value={form.taxNumber} onChange={set('taxNumber')} />
    <TextField label="Business phone" value={form.businessPhone} onChange={set('businessPhone')} />
    <TextField label="Business address" value={form.businessAddress} onChange={set('businessAddress')} />
    {message && <div className="alert success">{message}</div>}{error && <div className="alert error">{error}</div>}
    <div><button className="primary-button" disabled={saving}>{saving ? 'Saving…' : 'Save settings'}</button></div>
  </form></section></>
}


