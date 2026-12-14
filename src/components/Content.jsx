

import { Icon } from './Icon.jsx'

export function EmptyState({ title, body, action }) {
  return <div className="empty-state"><div className="empty-mark"><Icon name="grid" size={22} /></div><h3>{title}</h3><p>{body}</p>{action}</div>
}

export function PageHeader({ title, description, action }) {
  return <div className="page-heading"><div><p className="section-label">WORKSPACE</p><h1>{title}</h1><p>{description}</p></div>{action}</div>
}
