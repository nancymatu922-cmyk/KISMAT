import { useCallback, useEffect, useMemo, useState } from 'react'
import { api } from '../../lib/api.js'
import { Icon } from '../../components/Icon.jsx'
import { EmptyState, PageHeader } from '../../components/Content.jsx'
import DataTable from '../../components/DataTable.jsx'
import DashboardPage from '../dashboard/DashboardPage.jsx'
import InvoiceTable from '../invoices/InvoiceTable.jsx'
import RecordForm from '../invoices/RecordForm.jsx'
import ReportsPage from '../reports/ReportsPage.jsx'
import SettingsPage from '../settings/SettingsPage.jsx'
import UsersPage from '../users/UsersPage.jsx'
import IntegrationsPage from '../integrations/IntegrationsPage.jsx'

const navigation = [
  ['Dashboard', 'grid'], ['Invoices', 'invoice'], ['Customers', 'users'],
  ['Inventory', 'box'], ['Expenses', 'receipt'], ['Reports', 'chart'],
]
const managementNavigation = [['Settings', 'settings'], ['Users & roles', 'users'], ['Integrations', 'plug']]

export default function Workspace({ user, organization, settings, onSignOut, refreshIdentity }) {
  const [active, setActive] = useState(() => {
    const initialView = decodeURIComponent(window.location.hash.slice(1))
    return [...navigation, ...managementNavigation].some(([label]) => label === initialView) ? initialView : 'Dashboard'
  })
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

  useEffect(() => { queueMicrotask(loadPage) }, [loadPage, refreshKey])
  useEffect(() => {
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


