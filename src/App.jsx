import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { api } from './lib/api.js'
import './App.css'

const navigation = [
  ['Dashboard', 'grid'],
  ['Invoices', 'invoice'],
  ['Customers', 'users'],
  ['Inventory', 'box'],
  ['Expenses', 'receipt'],
  ['Reports', 'chart'],
]

const managementNavigation = [
  ['Settings', 'settings'],
  ['Users & roles', 'users'],
  ['Integrations', 'plug'],
]

function Icon({ name, size = 18 }) {
  const paths = {
    grid: <><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></>,
    invoice: <><path d="M6 2h9l3 3v17H6z"/><path d="M15 2v4h4M9 11h6M9 15h6M9 7h3"/></>,
    users: <><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></>,
    box: <><path d="M21 8l-9-5-9 5 9 5z"/><path d="M3 8v8l9 5 9-5V8M12 13v8"/></>,
    chart: <><path d="M3 3v18h18"/><path d="M7 16l4-5 4 3 5-7"/></>,
    settings: <><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.88l.06.06-1.42 1.42-.06-.06a1.7 1.7 0 0 0-1.88-.34 1.7 1.7 0 0 0-1 1.56V20h-2v-.48a1.7 1.7 0 0 0-1-1.56 1.7 1.7 0 0 0-1.88.34l-.06.06-1.42-1.42.06-.06A1.7 1.7 0 0 0 9.4 15a1.7 1.7 0 0 0-1.56-1H7v-2h.84A1.7 1.7 0 0 0 9.4 11a1.7 1.7 0 0 0-.34-1.88l-.06-.06 1.42-1.42.06.06A1.7 1.7 0 0 0 12.36 8a1.7 1.7 0 0 0 1-1.56V6h2v.44A1.7 1.7 0 0 0 16.44 8a1.7 1.7 0 0 0 1.88-.34l.06-.06 1.42 1.42-.06.06A1.7 1.7 0 0 0 19.4 11a1.7 1.7 0 0 0 1.56 1H21v2h-.04A1.7 1.7 0 0 0 19.4 15z"/></>,
    receipt: <><path d="M5 3h14v18l-3-2-4 2-4-2-3 2z"/><path d="M9 8h6M9 12h6M9 16h3"/></>,
    plug: <><path d="M12 22v-5M9 8V2M15 8V2M5 8h14v4a7 7 0 0 1-14 0z"/></>,
    search: <><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></>,
    plus: <><path d="M12 5v14M5 12h14"/></>,
    logout: <><path d="M10 17l5-5-5-5M15 12H3"/><path d="M12 3h7a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-7"/></>,
    arrow: <><path d="M5 12h14M14 7l5 5-5 5"/></>,
  }
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>
}

function currency(amount, code = 'KES') {
  return new Intl.NumberFormat('en-KE', {
    style: 'currency',
    currency: code,
    minimumFractionDigits: 2,
  }).format(Number(amount || 0))
}

function localDate(value, timezone = 'Africa/Nairobi') {
  if (!value) return '—'
  const dateOnly = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
  const date = new Date(dateOnly ? `${value}T00:00:00.000Z` : value)
  return new Intl.DateTimeFormat('en-KE', { dateStyle: 'medium', timeZone: dateOnly ? 'UTC' : timezone }).format(date)
}

function dateInTimezone(timezone = 'UTC', value = new Date()) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(value).map(({ type, value: part }) => [type, part]))
  return `${parts.year}-${parts.month}-${parts.day}`
}

const timezones = ['UTC', ...((Intl.supportedValuesOf?.('timeZone') || []).filter((timezone) => timezone !== 'UTC'))]

function useClock(timezone) {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 15000)
    return () => clearInterval(timer)
  }, [])
  return {
    date: new Intl.DateTimeFormat('en-KE', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', timeZone: timezone }).format(now),
    time: new Intl.DateTimeFormat('en-KE', { hour: '2-digit', minute: '2-digit', timeZone: timezone }).format(now),
    hour: Number(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hourCycle: 'h23', timeZone: timezone }).format(now)),
  }
}

function TextField({ label, type = 'text', value, onChange, required, min, step, placeholder, autoComplete, disabled }) {
  return <label className="field">{label}<input type={type} value={value ?? ''} onChange={(event) => onChange(event.target.value)} required={required} min={min} step={step} placeholder={placeholder} autoComplete={autoComplete} disabled={disabled} /></label>
}

function SelectField({ label, value, onChange, children, required }) {
  return <label className="field">{label}<select value={value} onChange={(event) => onChange(event.target.value)} required={required}>{children}</select></label>
}

function AuthScreen({ onAuthenticated }) {
  const [creating, setCreating] = useState(false)
  const [form, setForm] = useState({ email: '', password: '', name: '', organizationName: '' })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const update = (key) => (value) => setForm((current) => ({ ...current, [key]: value }))

  async function submit(event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      await api(creating ? '/auth/signup' : '/auth/login', {
        method: 'POST',
        body: creating ? form : { email: form.email, password: form.password },
      })
      onAuthenticated()
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setBusy(false)
    }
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
            <TextField label="Your name" value={form.name} onChange={update('name')} required autoComplete="name" />
            <TextField label="Business name" value={form.organizationName} onChange={update('organizationName')} required />
          </>}
          <TextField label="Email address" type="email" value={form.email} onChange={update('email')} required autoComplete="email" />
          <TextField label="Password" type="password" value={form.password} onChange={update('password')} required min={creating ? 12 : undefined} autoComplete={creating ? 'new-password' : 'current-password'} placeholder={creating ? 'At least 12 characters' : ''} />
          <button className="primary-button full-width" type="submit" disabled={busy}>{busy ? 'Please wait…' : creating ? 'Create workspace' : 'Sign in'} <Icon name="arrow" size={16} /></button>
        </form>
        <p className="auth-switch">{creating ? 'Already have a workspace?' : 'New to Ledger & Co.?'} <button onClick={() => { setCreating(!creating); setError('') }}>{creating ? 'Sign in' : 'Create an account'}</button></p>
        <p className="auth-security">Secure sign-in · Your business data stays private to your workspace</p>
      </section>
    </main>
  )
}

function BuildingIcon() {
  return <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 21V5l8-3 8 3v16M2 21h20M8 9h2M14 9h2M8 13h2M14 13h2M10 21v-4h4v4"/></svg>
}

function EmptyState({ title, body, action }) {
  return <div className="empty-state"><div className="empty-mark"><Icon name="grid" size={22} /></div><h3>{title}</h3><p>{body}</p>{action}</div>
}

function PageHeader({ title, description, action }) {
  return <div className="page-heading"><div><p className="section-label">WORKSPACE</p><h1>{title}</h1><p>{description}</p></div>{action}</div>
}

function DashboardPage({ data, user, timezone }) {
  const dateTime = useClock(timezone)
  const stats = data.stats
  const cards = [
    ['Revenue this month', currency(stats.monthlyRevenue), 'Invoices issued this month'],
    ['Outstanding invoices', currency(stats.outstandingAmount), `${stats.outstandingInvoices} open invoices`],
    ['Expenses this month', currency(stats.monthlyExpenses), 'Recorded business expenses'],
    ['Customers', stats.customers.toLocaleString('en-KE'), 'Active customer records'],
  ]
  return <>
    <PageHeader title={`Good ${dateTime.hour < 12 ? 'morning' : dateTime.hour < 18 ? 'afternoon' : 'evening'}, ${user.name.split(' ')[0]}`} description={`${dateTime.date} · ${dateTime.time}`} />
    <div className="stat-grid">{cards.map(([label, amount, description]) => <article className="stat-card" key={label}><span>{label}</span><strong>{amount}</strong><small>{description}</small></article>)}</div>
    <section className="panel table-panel">
      <div className="panel-heading"><div><h2>Recent invoices</h2><p>Latest activity in this workspace</p></div><a className="text-link" href="#invoices">View all <Icon name="arrow" size={15} /></a></div>
      <InvoiceTable rows={data.recentInvoices} timezone={timezone} />
      {data.recentInvoices.length === 0 && <EmptyState title="No invoices yet" body="Create an invoice to start tracking business income." action={<a className="primary-button compact" href="#invoices">Create invoice</a>} />}
    </section>
  </>
}

function InvoiceTable({ rows, timezone, onAction, onMpesa, onEmail, currencyCode = 'KES' }) {
  return <div className="table-scroll"><table><thead><tr><th>Invoice</th><th>Customer</th><th>Issued</th><th>Due</th><th>Amount</th><th>Status</th>{(onAction || onEmail) && <th>Action</th>}</tr></thead><tbody>
    {rows.map((invoice) => <tr key={invoice.id}>
      <td className="strong-cell">{invoice.invoice_number}</td><td>{invoice.customer_name}</td><td>{localDate(invoice.issue_date, timezone)}</td><td>{localDate(invoice.due_date, timezone)}</td><td>{currency(invoice.balance_due ?? invoice.total, currencyCode)}</td><td><span className={`status ${invoice.status}`}>{invoice.status}</span></td>
      {(onAction || onEmail) && <td><div className="row-actions">{invoice.status === 'draft' && onAction && <button className="table-action" onClick={() => onAction(invoice, 'sent')}>Issue</button>}{['sent', 'overdue'].includes(invoice.status) && onAction && <button className="table-action" onClick={() => onAction(invoice, 'paid')}>Record payment</button>}{['sent', 'overdue'].includes(invoice.status) && onMpesa && <button className="table-action" onClick={() => onMpesa(invoice)}>M-Pesa</button>}{onEmail && invoice.customer_email && invoice.status !== 'draft' && <button className="table-action" onClick={() => onEmail(invoice)}>Email</button>}</div></td>}
    </tr>)}
  </tbody></table></div>
}

function DataTable({ columns, rows, emptyTitle, emptyBody, onEdit, onDelete, onStockAdjust, currencyCode = 'KES', timezone = 'Africa/Nairobi' }) {
  const render = (row, key) => {
    if (['amount', 'unit_price'].includes(key)) return currency(row[key], currencyCode)
    if (key === 'incurred_on') return localDate(row[key], timezone)
    return row[key] ?? '—'
  }
  return rows.length ? <div className="panel table-panel"><div className="table-scroll"><table><thead><tr>{columns.map(([key, label]) => <th key={key}>{label}</th>)}{(onEdit || onDelete || onStockAdjust) && <th>Actions</th>}</tr></thead><tbody>{rows.map((row) => <tr key={row.id}>{columns.map(([key]) => <td key={key} className={key === 'name' || key === 'description' ? 'strong-cell' : ''}>{render(row, key)}</td>)}{(onEdit || onDelete || onStockAdjust) && <td><div className="row-actions">{onEdit && <button className="table-action" onClick={() => onEdit(row)}>Edit</button>}{onStockAdjust && <button className="table-action" onClick={() => onStockAdjust(row)}>Adjust stock</button>}{onDelete && <button className="table-action danger-text" onClick={() => onDelete(row)}>Archive</button>}</div></td>}</tr>)}</tbody></table></div></div> : <EmptyState title={emptyTitle} body={emptyBody} />
}

function Modal({ title, onClose, children }) {
  const dialogRef = useRef(null)
  const closeRef = useRef(onClose)

  useEffect(() => {
    closeRef.current = onClose
  }, [onClose])

  useEffect(() => {
    const previousFocus = document.activeElement
    const dialog = dialogRef.current
    const focusableSelector = 'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href], [tabindex]:not([tabindex="-1"])'
    const focusables = () => [...dialog.querySelectorAll(focusableSelector)]
    focusables()[0]?.focus()
    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        closeRef.current()
      }
      if (event.key !== 'Tab') return
      const items = focusables()
      if (!items.length) {
        event.preventDefault()
        dialog.focus()
      } else if (!dialog.contains(document.activeElement)) {
        event.preventDefault()
        const target = event.shiftKey ? items.at(-1) : items[0]
        target.focus()
      } else if (event.shiftKey && document.activeElement === items[0]) {
        event.preventDefault()
        items.at(-1).focus()
      } else if (!event.shiftKey && document.activeElement === items.at(-1)) {
        event.preventDefault()
        items[0].focus()
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      previousFocus?.focus?.()
    }
  }, [])

  return <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}><section ref={dialogRef} className="modal" role="dialog" tabIndex={-1} aria-modal="true" aria-labelledby="modal-title"><div className="modal-heading"><h2 id="modal-title">{title}</h2><button className="icon-button" onClick={onClose} aria-label="Close dialog">×</button></div>{children}</section></div>
}

function RecordForm({ type, row, customers = [], products = [], onSave, onClose, currencyCode = 'KES', timezone = 'Africa/Nairobi' }) {
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [fields, setFields] = useState(() => ({
    name: row?.name || '', email: row?.email || '', phone: row?.phone || '', company: row?.company || '',
    sku: row?.sku || '', description: row?.description || '', quantity: row?.quantity ?? 0,
    unitPrice: row?.unit_price ?? '', category: row?.category || '', vendor: row?.vendor || '',
    amount: row?.amount ?? '', incurredOn: row?.incurred_on?.slice(0, 10) || dateInTimezone(timezone),
    customerId: customers[0]?.id || '', dueDate: '', tax: '0',
    itemDescription: products[0]?.name || '', itemProductId: products[0]?.id || '', itemQuantity: 1,
    itemPrice: products[0]?.unit_price || '',
  }))
  const set = (key) => (value) => setFields((current) => ({ ...current, [key]: value }))

  function chooseProduct(id) {
    const product = products.find((candidate) => candidate.id === id)
    setFields((current) => ({ ...current, itemProductId: id, itemDescription: product?.name || '', itemPrice: product?.unit_price || '' }))
  }

  async function submit(event) {
    event.preventDefault()
    setSaving(true)
    setError('')
    try {
      let payload
      if (type === 'customer') payload = { name: fields.name, email: fields.email, phone: fields.phone, company: fields.company }
      if (type === 'product') payload = { sku: fields.sku, name: fields.name, description: fields.description, quantity: Number(fields.quantity), unitPrice: Number(fields.unitPrice) }
      if (type === 'expense') payload = { description: fields.description, category: fields.category, vendor: fields.vendor, amount: Number(fields.amount), incurredOn: fields.incurredOn }
      if (type === 'invoice') payload = {
        customerId: fields.customerId,
        dueDate: fields.dueDate || null,
        tax: Number(fields.tax || 0),
        items: [{ productId: fields.itemProductId || null, description: fields.itemDescription, quantity: Number(fields.itemQuantity), unitPrice: Number(fields.itemPrice) }],
      }
      await onSave(payload)
      onClose()
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setSaving(false)
    }
  }

  const title = `${row ? 'Update' : 'New'} ${type}`
  return <Modal title={title} onClose={onClose}><form className="form-stack" onSubmit={submit}>
    {type === 'customer' && <>
      <TextField label="Customer name" value={fields.name} onChange={set('name')} required />
      <TextField label="Email" type="email" value={fields.email} onChange={set('email')} />
      <TextField label="Phone" value={fields.phone} onChange={set('phone')} />
      <TextField label="Company" value={fields.company} onChange={set('company')} />
    </>}
    {type === 'product' && <>
      <TextField label="Product name" value={fields.name} onChange={set('name')} required />
      <TextField label="SKU" value={fields.sku} onChange={set('sku')} required />
      <TextField label="Description" value={fields.description} onChange={set('description')} />
      <div className="field-row"><TextField label="Quantity in stock" type="number" value={fields.quantity} onChange={set('quantity')} required min="0" step="1" /><TextField label={`Unit price (${currencyCode})`} type="number" value={fields.unitPrice} onChange={set('unitPrice')} required min="0" step="0.01" /></div>
    </>}
    {type === 'expense' && <>
      <TextField label="Description" value={fields.description} onChange={set('description')} required />
      <div className="field-row"><TextField label="Category" value={fields.category} onChange={set('category')} required /><TextField label="Vendor" value={fields.vendor} onChange={set('vendor')} /></div>
      <div className="field-row"><TextField label={`Amount (${currencyCode})`} type="number" value={fields.amount} onChange={set('amount')} required min="0.01" step="0.01" /><TextField label="Date incurred" type="date" value={fields.incurredOn} onChange={set('incurredOn')} required /></div>
    </>}
    {type === 'invoice' && <>
      <SelectField label="Customer" value={fields.customerId} onChange={set('customerId')} required>{customers.map((customer) => <option value={customer.id} key={customer.id}>{customer.name}</option>)}</SelectField>
      {customers.length === 0 && <p className="field-hint">Add a customer before creating an invoice.</p>}
      {products.length > 0 && <SelectField label="From inventory (optional)" value={fields.itemProductId} onChange={chooseProduct}><option value="">Custom line item</option>{products.map((product) => <option value={product.id} key={product.id}>{product.name} · {currency(product.unit_price, currencyCode)}</option>)}</SelectField>}
      <TextField label="Item description" value={fields.itemDescription} onChange={set('itemDescription')} required />
      <div className="field-row"><TextField label="Quantity" type="number" value={fields.itemQuantity} onChange={set('itemQuantity')} required min="1" step="1" /><TextField label={`Unit price (${currencyCode})`} type="number" value={fields.itemPrice} onChange={set('itemPrice')} required min="0" step="0.01" /></div>
      <div className="field-row"><TextField label={`Tax (${currencyCode})`} type="number" value={fields.tax} onChange={set('tax')} min="0" step="0.01" /><TextField label="Due date" type="date" value={fields.dueDate} onChange={set('dueDate')} /></div>
    </>}
    {error && <div className="alert error" role="alert">{error}</div>}
    <div className="modal-actions"><button type="button" className="secondary-button" onClick={onClose}>Cancel</button><button type="submit" className="primary-button" disabled={saving || (type === 'invoice' && customers.length === 0)}>{saving ? 'Saving…' : `Save ${type}`}</button></div>
  </form></Modal>
}

function SettingsPage({ settings, refresh }) {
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

function IntegrationsPage({ integrations }) {
  return <><PageHeader title="Integrations" description="Connection readiness for services used by this workspace." /><div className="integration-list">{integrations.map((integration) => <article className="panel integration-card" key={integration.id}><div><div className="integration-title"><h2>{integration.name}</h2><span className={`status ${integration.status}`}>{integration.status.replaceAll('_', ' ')}</span></div><p>{integration.id === 'email' ? 'Send customer invoices using your configured SMTP provider.' : integration.id === 'mpesa' ? 'Request M-Pesa STK payments and reconcile Daraja callbacks.' : 'eTIMS API access requires the registered business’s KRA-issued integration specifications and credentials.'}</p>{integration.status !== 'ready' && <small>Configure provider credentials in the deployment environment. No transactions are simulated.</small>}</div></article>)}</div></>
}

function App() {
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

  useEffect(() => { loadIdentity() }, [loadIdentity])

  if (booting) return <main className="screen-state"><div className="spinner" /><p>Connecting to your workspace…</p></main>
  if (serviceError && !user) return <main className="screen-state"><div className="brand-icon"><BuildingIcon /></div><h1>Workspace unavailable</h1><p>{serviceError}</p><button className="primary-button" onClick={() => { setBooting(true); loadIdentity() }}>Retry connection</button></main>
  if (!user) return <AuthScreen onAuthenticated={loadIdentity} />
  async function completeSignOut() {
    await api('/auth/logout', { method: 'POST' })
    setUser(null)
  }

  return <Workspace user={user} organization={organization} settings={settings} onSignOut={completeSignOut} refreshIdentity={loadIdentity} />
}

function Workspace({ user, organization, settings, onSignOut, refreshIdentity }) {
  const [active, setActive] = useState('Dashboard')
  const [data, setData] = useState(null)
  const [customers, setCustomers] = useState([])
  const [products, setProducts] = useState([])
  const [integrations, setIntegrations] = useState([])
  const [query, setQuery] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [loading, setLoading] = useState(true)
  const [modal, setModal] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)
  const currencyCode = settings?.currency || 'KES'

  const loadPage = useCallback(async () => {
    setLoading(true); setError('')
    try {
      const paths = {
        Dashboard: '/dashboard',
        Invoices: '/invoices',
        Customers: '/customers',
        Inventory: '/products',
        Expenses: '/expenses',
        Reports: '/reports/summary',
        Settings: '/settings',
        'Users & roles': '/users',
        Integrations: '/integrations',
      }
      const result = await api(paths[active])
      setData(result)
      if (active === 'Invoices') {
        const [customerRows, productRows, integrationRows] = await Promise.all([api('/customers'), api('/products'), api('/integrations')])
        setCustomers(customerRows); setProducts(productRows); setIntegrations(integrationRows)
      }
      if (active === 'Inventory') setProducts(result)
      if (active === 'Customers') setCustomers(result)
    } catch (requestError) {
      setError(requestError.message)
      if (requestError.message === 'Sign in to continue.') await refreshIdentity()
    } finally { setLoading(false) }
  }, [active, refreshIdentity])

  useEffect(() => { loadPage() }, [loadPage, refreshKey])
  useEffect(() => {
    if (location.hash) setActive(decodeURIComponent(location.hash.slice(1)))
    const onHashChange = () => {
      const view = decodeURIComponent(location.hash.slice(1))
      if (view) setActive(view)
    }
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])

  const title = active === 'Users & roles' ? active : active
  const filtered = useMemo(() => {
    if (!Array.isArray(data) || !query) return data
    return data.filter((row) => Object.values(row).some((value) => String(value ?? '').toLowerCase().includes(query.toLowerCase())))
  }, [data, query])
  const refresh = () => setRefreshKey((key) => key + 1)

  async function saveRecord(type, payload, row) {
    const path = type === 'customer' ? '/customers' : type === 'product' ? '/products' : type === 'expense' ? '/expenses' : '/invoices'
    await api(row ? `${path}/${row.id}` : path, { method: row ? 'PATCH' : 'POST', body: payload })
    refresh()
  }

  async function archiveRow(row, type) {
    if (!window.confirm(`Archive ${row.name || row.description}?`)) return
    try {
      await api(`/${type}/${row.id}`, { method: 'DELETE' })
      refresh()
    } catch (requestError) { setError(requestError.message) }
  }

  async function invoiceAction(invoice, action) {
    try {
      if (action === 'sent') {
        await api(`/invoices/${invoice.id}/status`, { method: 'PATCH', body: { status: 'sent' } })
      } else {
        const amount = window.prompt(`Confirm received payment amount in ${currencyCode}:`, String(invoice.balance_due ?? invoice.total))
        if (amount === null) return
        const value = Number(amount)
        if (!Number.isFinite(value) || value <= 0) throw new Error('Enter a valid payment amount.')
        await api(`/invoices/${invoice.id}/payments`, { method: 'POST', body: { amount: value } })
      }
      refresh()
    } catch (requestError) { setError(requestError.message) }
  }

  async function updateRole(member, role) {
    try {
      await api(`/users/${member.id}/role`, { method: 'PATCH', body: { role } })
      refresh()
    } catch (requestError) { setError(requestError.message) }
  }

  async function emailInvoice(invoice) {
    try {
      await api(`/invoices/${invoice.id}/email`, { method: 'POST' })
      setError('')
      setNotice(`Invoice ${invoice.invoice_number} emailed to ${invoice.customer_email}.`)
    } catch (requestError) { setError(requestError.message) }
  }

  async function adjustStock(product) {
    const rawAdjustment = window.prompt(`Enter a stock adjustment for ${product.name} (positive to add, negative to remove):`, '1')
    if (rawAdjustment === null) return
    const adjustment = Number(rawAdjustment)
    if (!Number.isInteger(adjustment) || adjustment === 0) {
      setError('Enter a non-zero whole number for the stock adjustment.')
      return
    }
    try {
      await api(`/products/${product.id}/stock`, { method: 'PATCH', body: { adjustment } })
      setError('')
      setNotice(`Stock updated for ${product.name}.`)
      refresh()
    } catch (requestError) { setError(requestError.message) }
  }

  async function mpesaInvoice(invoice) {
    const phone = window.prompt(`Request ${currency(invoice.balance_due ?? invoice.total, currencyCode)} by M-Pesa.\nEnter the customer's Kenyan mobile number:`)
    if (phone === null) return
    if (!window.confirm(`Send an M-Pesa payment prompt to ${phone} for ${currency(invoice.balance_due ?? invoice.total, currencyCode)}?`)) return
    try {
      const result = await api(`/invoices/${invoice.id}/mpesa`, { method: 'POST', body: { phone } })
      setError('')
      setNotice(result.message || 'M-Pesa prompt sent.')
      refresh()
    } catch (requestError) { setError(requestError.message) }
  }

  async function handleSignOut() {
    try {
      await onSignOut()
    } catch (requestError) { setError(requestError.message) }
  }

  async function refreshSettings() {
    await refreshIdentity()
    refresh()
  }

  const addButton = ['Customers', 'Inventory', 'Invoices', 'Expenses'].includes(active)
    ? <button className="primary-button compact" onClick={() => setModal(active === 'Customers' ? 'customer' : active === 'Inventory' ? 'product' : active === 'Expenses' ? 'expense' : 'invoice')}><Icon name="plus" size={15} /> New {active === 'Customers' ? 'customer' : active === 'Inventory' ? 'product' : active === 'Expenses' ? 'expense' : 'invoice'}</button>
    : null
  return <div className="app-shell">
    <aside className="sidebar">
      <a className="side-brand" href="#Dashboard"><div className="mini-mark">L</div><span>Ledger &amp; Co.</span></a>
      <div className="nav-caption">BUSINESS</div>
      <nav>{navigation.map(([label, icon]) => <a href={`#${label}`} key={label} aria-label={label} aria-current={active === label ? 'page' : undefined} className={active === label ? 'active' : ''}><Icon name={icon} /><span>{label}</span></a>)}</nav>
      <div className="nav-caption manage-caption">MANAGE</div>
      <nav>{managementNavigation.map(([label, icon]) => <a href={`#${label}`} key={label} aria-label={label} aria-current={active === label ? 'page' : undefined} className={active === label ? 'active' : ''}><Icon name={icon} /><span>{label}</span></a>)}</nav>
      <div className="sidebar-bottom">
        <div className="workspace-card"><span className="workspace-dot" /><span>{organization?.name}</span></div>
        <div className="profile"><div className="avatar">{user.name.split(/\s+/).map((part) => part[0]).join('').slice(0, 2).toUpperCase()}</div><div className="profile-copy"><strong>{user.name}</strong><small>{user.role}</small></div><button className="signout" onClick={handleSignOut} aria-label="Sign out"><Icon name="logout" size={16} /></button></div>
      </div>
    </aside>
    <main className="workspace">
      <header className="topbar"><div><p>BUSINESS BACK OFFICE</p><h2>{title}</h2></div><div className="top-actions">{Array.isArray(data) && <label className="search"><Icon name="search" size={16} /><input aria-label={`Search ${active.toLowerCase()}`} value={query} onChange={(event) => setQuery(event.target.value)} placeholder={`Search ${active.toLowerCase()}`} /></label>}{addButton}</div></header>
      <div className="content">
        {error && <div className="alert error" role="alert">{error}<button onClick={() => setError('')} aria-label="Dismiss error">×</button></div>}
        {notice && <div className="alert success" role="status">{notice}<button onClick={() => setNotice('')} aria-label="Dismiss message">×</button></div>}
        {loading && <div className="loading-line"><div className="spinner" />Loading current workspace data…</div>}
        {!loading && !error && <>
          {active === 'Dashboard' && <DashboardPage data={data} user={user} timezone={settings?.timezone || 'Africa/Nairobi'} />}
          {active === 'Customers' && <><PageHeader title="Customers" description="Customer records for this workspace." /><DataTable rows={filtered} columns={[['name','Name'],['company','Company'],['email','Email'],['phone','Phone']]} emptyTitle="No customers yet" emptyBody="Add your first customer to prepare invoices." onEdit={(row) => setModal(`customer:${row.id}`)} onDelete={(row) => archiveRow(row, 'customers')} /></>}
          {active === 'Inventory' && <><PageHeader title="Inventory" description="Manage product records, pricing, and stock counts." /><DataTable rows={filtered} currencyCode={currencyCode} columns={[['sku','SKU'],['name','Product'],['quantity','In stock'],['unit_price','Unit price']]} emptyTitle="Inventory is empty" emptyBody="Add products and services to your catalog." onEdit={(row) => setModal(`product:${row.id}`)} onStockAdjust={adjustStock} onDelete={(row) => archiveRow(row, 'products')} /></>}
          {active === 'Invoices' && <><PageHeader title="Invoices" description="Create invoices, issue them to customers, and record payments." /><div className="panel table-panel"><InvoiceTable rows={filtered} timezone={settings?.timezone} currencyCode={currencyCode} onAction={invoiceAction} onEmail={emailInvoice} onMpesa={integrations.some((integration) => integration.id === 'mpesa' && integration.status === 'ready') ? mpesaInvoice : null} />{!data.length && <EmptyState title="No invoices yet" body="Create your first invoice. It will be saved as a draft until you issue it." />}</div></>}
          {active === 'Expenses' && <><PageHeader title="Expenses" description={`Track business expenses in ${currencyCode}.`} /><DataTable rows={filtered} currencyCode={currencyCode} timezone={settings?.timezone} columns={[['description','Description'],['category','Category'],['vendor','Vendor'],['amount','Amount'],['incurred_on','Date']]} emptyTitle="No expenses recorded" emptyBody="Add business expenses to keep your reports current." onEdit={(row) => setModal(`expense:${row.id}`)} onDelete={(row) => archiveRow(row, 'expenses')} /></>}
          {active === 'Reports' && <ReportsPage data={data} currencyCode={currencyCode} />}
          {active === 'Settings' && <SettingsPage settings={data} refresh={refreshSettings} />}
          {active === 'Users & roles' && <UsersPage rows={data} currentUser={user} onRoleChange={updateRole} />}
          {active === 'Integrations' && <IntegrationsPage integrations={data} />}
        </>}
        {!loading && error && <button className="secondary-button" onClick={loadPage}>Retry</button>}
      </div>
    </main>
    {modal && <RecordForm type={modal.split(':')[0]} row={modal.includes(':') ? data.find((row) => row.id === modal.split(':')[1]) : null} customers={customers} products={products} onSave={(payload) => saveRecord(modal.split(':')[0], payload, modal.includes(':') ? data.find((row) => row.id === modal.split(':')[1]) : null)} onClose={() => setModal('')} currencyCode={currencyCode} timezone={settings?.timezone || 'Africa/Nairobi'} />}
  </div>
}

function ReportsPage({ data, currencyCode }) {
  return <><PageHeader title="Reports" description="Live totals based on invoices and expenses recorded in your workspace." /><div className="stat-grid"><article className="stat-card"><span>Revenue</span><strong>{currency(data.revenue.total, currencyCode)}</strong><small>{data.revenue.count} issued invoices</small></article><article className="stat-card"><span>Expenses</span><strong>{currency(data.expenses.total, currencyCode)}</strong><small>{data.expenses.count} recorded expenses</small></article><article className="stat-card"><span>Net</span><strong>{currency(data.net, currencyCode)}</strong><small>Revenue less expenses</small></article></div><section className="panel"><div className="panel-heading"><div><h2>Invoice status</h2><p>Invoice totals grouped by status</p></div></div><div className="status-list">{data.invoiceStatuses.map((status) => <div key={status.status}><span className={`status ${status.status}`}>{status.status}</span><strong>{status.count}</strong><span>{currency(status.amount, currencyCode)}</span></div>)}{data.invoiceStatuses.length === 0 && <EmptyState title="No report data yet" body="Your reports will populate as invoices and expenses are recorded." />}</div></section></>
}

function UsersPage({ rows, currentUser, onRoleChange }) {
  return <><PageHeader title="Users & roles" description="Review workspace access. Only the owner can change member roles." /><div className="panel table-panel"><div className="table-scroll"><table><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Access</th></tr></thead><tbody>{rows.map((member) => <tr key={member.id}><td className="strong-cell">{member.display_name}</td><td>{member.email}</td><td>{member.role === 'owner' || currentUser.role !== 'owner' ? <span className="status">{member.role}</span> : <select className="role-select" value={member.role} onChange={(event) => onRoleChange(member, event.target.value)}><option value="admin">Admin</option><option value="accountant">Accountant</option><option value="staff">Staff</option></select>}</td><td>{member.role === 'owner' ? 'Workspace owner' : 'Workspace member'}</td></tr>)}</tbody></table></div></div></>
}

export default App
