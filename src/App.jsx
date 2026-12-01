import { useState } from 'react'
import './App.css'

const Icon = ({ name, size = 18 }) => {
  const paths = {
    grid: <><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></>,
    invoice: <><path d="M6 2h9l3 3v17H6z"/><path d="M15 2v4h4M9 11h6M9 15h6M9 7h3"/></>,
    users: <><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></>,
    box: <><path d="M21 8l-9-5-9 5 9 5z"/><path d="M3 8v8l9 5 9-5V8M12 13v8"/></>,
    chart: <><path d="M3 3v18h18"/><path d="M7 16l4-5 4 3 5-7"/></>,
    settings: <><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.88l.06.06-1.42 1.42-.06-.06a1.7 1.7 0 0 0-1.88-.34 1.7 1.7 0 0 0-1 1.56V20h-2v-.48a1.7 1.7 0 0 0-1-1.56 1.7 1.7 0 0 0-1.88.34l-.06.06-1.42-1.42.06-.06A1.7 1.7 0 0 0 9.4 15a1.7 1.7 0 0 0-1.56-1H7v-2h.84A1.7 1.7 0 0 0 9.4 11a1.7 1.7 0 0 0-.34-1.88l-.06-.06 1.42-1.42.06.06A1.7 1.7 0 0 0 12.36 8a1.7 1.7 0 0 0 1-1.56V6h2v.44A1.7 1.7 0 0 0 16.44 8a1.7 1.7 0 0 0 1.88-.34l.06-.06 1.42 1.42-.06.06A1.7 1.7 0 0 0 19.4 11a1.7 1.7 0 0 0 1.56 1H21v2h-.04A1.7 1.7 0 0 0 19.4 15z"/></>,
    search: <><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></>,
    bell: <><path d="M18 8a6 6 0 1 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/></>,
    arrow: <><path d="M5 12h14M14 7l5 5-5 5"/></>,
    plus: <><path d="M12 5v14M5 12h14"/></>,
  }
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>
}

function Login({ onLogin }) {
  const [showAuth, setShowAuth] = useState(false)
  const [email, setEmail] = useState('')

  if (showAuth) {
    return (
      <main className="auth-page">
        <section className="auth-card">
          <BrandIcon />
          <h2>Ledger &amp; Co. Business Back Office</h2>
          <p className="auth-subtitle">Sign in to continue</p>
          <button className="social-button" onClick={onLogin}><GoogleIcon />Continue with Google</button>
          <button className="social-button" onClick={onLogin}><AppleIcon />Continue with Apple</button>
          <button className="social-button" onClick={onLogin}><span className="x-mark">X</span>Continue with X</button>
          <div className="divider"><span>OR</span></div>
          <label>Email address
            <input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Enter your email" type="email" />
          </label>
          <button className="auth-primary" onClick={onLogin} disabled={!email}>Continue with email</button>
          <p className="legal">By continuing, you agree to the <a href="#privacy">Privacy</a> and <a href="#terms">Terms</a></p>
        </section>
      </main>
    )
  }

  return (
    <main className="login-page">
      <section className="login-card">
        <BrandIcon />
        <div className="eyebrow">BUSINESS BACK OFFICE</div>
        <h1>Your work, in good order.</h1>
        <p className="login-copy">Sign in securely with your AppDeploy account to open your business workspace. The owner role is assigned automatically when you use the same verified email as your AppDeploy account.</p>
        <button className="login-button" onClick={() => setShowAuth(true)}>Sign in to your workspace <Icon name="arrow" size={18} /></button>
      </section>
    </main>
  )
}

function BrandIcon() {
  return <div className="brand-icon"><svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M6 21V9l6-4 6 4v12"/><path d="M3 21h18M9 21v-7h6v7M9 10h6M12 5V2"/></svg></div>
}

function GoogleIcon() {
  return <svg width="18" height="18" viewBox="0 0 18 18"><path fill="#4285F4" d="M17.64 9.2c0-.64-.06-1.26-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.92c1.7-1.57 2.68-3.88 2.68-6.62z"/><path fill="#34A853" d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.92-2.26c-.8.54-1.84.86-3.04.86-2.35 0-4.33-1.58-5.04-3.71H.96v2.33A9 9 0 0 0 9 18z"/><path fill="#FBBC05" d="M3.96 10.71A5.4 5.4 0 0 1 3.68 9c0-.59.1-1.16.28-1.71V4.96H.96A9 9 0 0 0 0 9c0 1.45.35 2.82.96 4.04z"/><path fill="#EA4335" d="M9 3.58c1.32 0 2.5.45 3.44 1.35l2.58-2.58A8.65 8.65 0 0 0 9 0 9 9 0 0 0 .96 4.96l3 2.33C4.67 5.16 6.65 3.58 9 3.58z"/></svg>
}
function AppleIcon() {
  return <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M17.05 20.28c-.98.95-2.05.8-3.08.35-1.09-.46-2.09-.48-3.24 0-1.44.62-2.2.44-3.06-.35C2.79 15.25 3.51 7.59 9.05 7.31c1.35.07 2.29.74 3.08.79 1.18-.24 2.31-.93 3.57-.84 1.51.12 2.65.72 3.4 1.8-3.12 1.87-2.38 5.98.48 7.13-.57 1.5-1.31 2.99-2.53 4.09zM12.03 7.25C11.88 5.02 13.69 3.18 15.77 3c.29 2.58-2.34 4.5-3.74 4.25z"/></svg>
}

function Dashboard() {
  const [active, setActive] = useState('Dashboard')
  const [range, setRange] = useState('This month')
  const [search, setSearch] = useState('')

  const nav = [
    ['Dashboard','grid'], ['Invoices','invoice'], ['Customers','users'], ['Inventory','box'], ['Reports','chart']
  ]
  const invoices = [
    ['INV-2048','Northstar Studio','Jul 28, 2026','$4,820.00','Paid'],
    ['INV-2047','Aster & Pine','Jul 27, 2026','$2,140.50','Pending'],
    ['INV-2046','Fieldwork Co.','Jul 25, 2026','$8,650.00','Paid'],
    ['INV-2045','Morrow Design','Jul 24, 2026','$1,275.00','Overdue'],
  ]

  return (
    <div className="dashboard">
      <aside className="sidebar">
        <div className="side-brand"><div className="mini-mark"><span>L</span></div><strong>Ledger &amp; Co.</strong></div>
        <nav>
          {nav.map(([label, icon]) => <button key={label} className={active === label ? 'active' : ''} onClick={() => setActive(label)}><Icon name={icon} /><span>{label}</span></button>)}
        </nav>
        <div className="side-bottom">
          <button><Icon name="settings" /><span>Settings</span></button>
          <div className="profile"><div className="avatar">AM</div><div><strong>Alex Morgan</strong><small>Administrator</small></div></div>
        </div>
      </aside>

      <main className="workspace">
        <header className="topbar">
          <div><small>Workspace</small><h2>{active}</h2></div>
          <div className="top-actions">
            <label className="search"><Icon name="search" size={17}/><input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search" /></label>
            <button className="icon-button" aria-label="Notifications"><Icon name="bell" /></button>
            <button className="new-button"><Icon name="plus" size={16}/>New invoice</button>
          </div>
        </header>

        <div className="content">
          <div className="welcome-row">
            <div><p className="date-label">Tuesday, July 28</p><h1>Good morning, Alex</h1></div>
            <select value={range} onChange={e => setRange(e.target.value)}><option>This month</option><option>Last month</option><option>This quarter</option></select>
          </div>

          <section className="stat-grid">
            <article><div className="stat-top"><span>Revenue</span><span className="trend up">+12.5%</span></div><strong>$48,240</strong><small>vs. $42,860 last month</small></article>
            <article><div className="stat-top"><span>Outstanding</span><span className="trend">3 invoices</span></div><strong>$12,390</strong><small>$8,650 due this month</small></article>
            <article><div className="stat-top"><span>Expenses</span><span className="trend down">-4.2%</span></div><strong>$16,870</strong><small>vs. $17,610 last month</small></article>
            <article><div className="stat-top"><span>Net profit</span><span className="trend up">+18.2%</span></div><strong>$31,370</strong><small>65% profit margin</small></article>
          </section>

          <section className="main-grid">
            <article className="panel cashflow">
              <div className="panel-head"><div><span>Cash flow</span><h3>$48,240</h3></div><div className="legend"><span><i className="income"/>Income</span><span><i className="expense"/>Expenses</span></div></div>
              <div className="chart">
                <div className="grid-lines"><i/><i/><i/><i/></div>
                <svg viewBox="0 0 640 180" preserveAspectRatio="none">
                  <defs><linearGradient id="area" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#1f6b63" stopOpacity=".18"/><stop offset="1" stopColor="#1f6b63" stopOpacity="0"/></linearGradient></defs>
                  <path d="M0 150 C55 145,65 120,110 125 S170 78,215 92 S275 130,320 102 S380 56,425 70 S485 115,530 82 S590 42,640 48 L640 180 L0 180Z" fill="url(#area)"/>
                  <path d="M0 150 C55 145,65 120,110 125 S170 78,215 92 S275 130,320 102 S380 56,425 70 S485 115,530 82 S590 42,640 48" fill="none" stroke="#1f6b63" strokeWidth="3"/>
                  <path d="M0 164 C60 156,85 146,125 151 S195 119,240 130 S300 145,350 137 S420 105,470 118 S555 104,640 112" fill="none" stroke="#b8a45a" strokeWidth="2" strokeDasharray="5 5"/>
                </svg>
                <div className="chart-labels"><span>Jul 1</span><span>Jul 7</span><span>Jul 14</span><span>Jul 21</span><span>Jul 28</span></div>
              </div>
            </article>

            <article className="panel balance">
              <div className="panel-head"><span>Bank accounts</span><button>View all</button></div>
              <div className="account"><div className="account-icon">••</div><div><strong>Business checking</strong><small>•••• 4821</small></div><b>$36,820</b></div>
              <div className="account"><div className="account-icon tax">T</div><div><strong>Tax reserve</strong><small>•••• 1098</small></div><b>$11,420</b></div>
              <button className="connect">+ Connect account</button>
            </article>
          </section>

          <section className="panel table-panel">
            <div className="panel-head"><div><span>Recent invoices</span><small>4 of 24</small></div><button>View all</button></div>
            <table>
              <thead><tr><th>Invoice</th><th>Customer</th><th>Date</th><th>Amount</th><th>Status</th></tr></thead>
              <tbody>{invoices.map(row => <tr key={row[0]}>{row.map((cell,i) => i === 4 ? <td key={i}><span className={`status ${cell.toLowerCase()}`}>{cell}</span></td> : <td key={i}>{cell}</td>)}</tr>)}</tbody>
            </table>
          </section>
        </div>
      </main>
    </div>
  )
}

export default function App() {
  const [signedIn, setSignedIn] = useState(false)
  return signedIn ? <Dashboard /> : <Login onLogin={() => setSignedIn(true)} />
}
