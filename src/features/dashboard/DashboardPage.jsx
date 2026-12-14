import { useClock } from '../../hooks/useClock.js'
import { currency } from '../../lib/format.js'
import { Icon } from '../../components/Icon.jsx'
import { EmptyState, PageHeader } from '../../components/Content.jsx'
import InvoiceTable from '../invoices/InvoiceTable.jsx'

export default function DashboardPage({ data, user, timezone }) {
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


