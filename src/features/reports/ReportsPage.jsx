import { currency } from '../../lib/format.js'
import { EmptyState, PageHeader } from '../../components/Content.jsx'

export default function ReportsPage({ data, currencyCode }) {
    return <><PageHeader title="Reports" description="Live totals based on invoices and expenses recorded in your workspace." /><div className="stat-grid"><article className="stat-card"><span>Revenue</span><strong>{currency(data.revenue.total, currencyCode)}</strong><small>{data.revenue.count} issued invoices</small></article><article className="stat-card"><span>Expenses</span><strong>{currency(data.expenses.total, currencyCode)}</strong><small>{data.expenses.count} recorded expenses</small></article><article className="stat-card"><span>Net</span><strong>{currency(data.net, currencyCode)}</strong><small>Revenue less expenses</small></article></div><section className="panel"><div className="panel-heading"><div><h2>Invoice status</h2><p>Invoice totals grouped by status</p></div></div><div className="status-list">{data.invoiceStatuses.map((status) => <div key={status.status}><span className={`status ${status.status}`}>{status.status}</span><strong>{status.count}</strong><span>{currency(status.amount, currencyCode)}</span></div>)}{data.invoiceStatuses.length === 0 && <EmptyState title="No report data yet" body="Your reports will populate as invoices and expenses are recorded." />}</div></section></>
}


