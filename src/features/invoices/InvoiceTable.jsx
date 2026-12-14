import { currency, localDate } from '../../lib/format.js'

export default function InvoiceTable({ rows, timezone, onAction, onMpesa, onEmail, currencyCode = 'KES' }) {
    return <div className="table-scroll"><table><thead><tr><th>Invoice</th><th>Customer</th><th>Issued</th><th>Due</th><th>Amount</th><th>Status</th>{(onAction || onEmail) && <th>Action</th>}</tr></thead><tbody>
    {rows.map((invoice) => <tr key={invoice.id}>
      <td className="strong-cell">{invoice.invoice_number}</td><td>{invoice.customer_name}</td><td>{localDate(invoice.issue_date, timezone)}</td><td>{localDate(invoice.due_date, timezone)}</td><td>{currency(invoice.balance_due ?? invoice.total, currencyCode)}</td><td><span className={`status ${invoice.status}`}>{invoice.status}</span></td>
      {(onAction || onEmail) && <td><div className="row-actions">{invoice.status === 'draft' && onAction && <button className="table-action" onClick={() => onAction(invoice, 'sent')}>Issue</button>}{['sent', 'overdue'].includes(invoice.status) && onAction && <button className="table-action" onClick={() => onAction(invoice, 'paid')}>Record payment</button>}{['sent', 'overdue'].includes(invoice.status) && onMpesa && <button className="table-action" onClick={() => onMpesa(invoice)}>M-Pesa</button>}{onEmail && invoice.customer_email && invoice.status !== 'draft' && <button className="table-action" onClick={() => onEmail(invoice)}>Email</button>}</div></td>}
    </tr>)}
  </tbody></table></div>
}


