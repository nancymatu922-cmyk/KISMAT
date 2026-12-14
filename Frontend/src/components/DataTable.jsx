import { currency, localDate } from '../lib/format.js'
import { EmptyState } from './Content.jsx'

export default function DataTable({ columns, rows, emptyTitle, emptyBody, onEdit, onDelete, onStockAdjust, currencyCode = 'KES', timezone = 'Africa/Nairobi' }) {
    const render = (row, key) => {
    if (['amount', 'unit_price'].includes(key)) return currency(row[key], currencyCode)
    if (key === 'incurred_on') return localDate(row[key], timezone)
    return row[key] ?? '—'
  }
  return rows.length ? <div className="panel table-panel"><div className="table-scroll"><table><thead><tr>{columns.map(([key, label]) => <th key={key}>{label}</th>)}{(onEdit || onDelete || onStockAdjust) && <th>Actions</th>}</tr></thead><tbody>{rows.map((row) => <tr key={row.id}>{columns.map(([key]) => <td key={key} className={key === 'name' || key === 'description' ? 'strong-cell' : ''}>{render(row, key)}</td>)}{(onEdit || onDelete || onStockAdjust) && <td><div className="row-actions">{onEdit && <button className="table-action" onClick={() => onEdit(row)}>Edit</button>}{onStockAdjust && <button className="table-action" onClick={() => onStockAdjust(row)}>Adjust stock</button>}{onDelete && <button className="table-action danger-text" onClick={() => onDelete(row)}>Archive</button>}</div></td>}</tr>)}</tbody></table></div></div> : <EmptyState title={emptyTitle} body={emptyBody} />
}


