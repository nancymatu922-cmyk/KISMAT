import { PageHeader } from '../../components/Content.jsx'

export default function IntegrationsPage({ integrations }) {
    return <><PageHeader title="Integrations" description="Connection readiness for services used by this workspace." /><div className="integration-list">{integrations.map((integration) => <article className="panel integration-card" key={integration.id}><div><div className="integration-title"><h2>{integration.name}</h2><span className={`status ${integration.status}`}>{integration.status.replaceAll('_', ' ')}</span></div><p>{integration.id === 'email' ? 'Send customer invoices using your configured SMTP provider.' : integration.id === 'mpesa' ? 'Request M-Pesa STK payments and reconcile Daraja callbacks.' : 'eTIMS API access requires the registered business’s KRA-issued integration specifications and credentials.'}</p>{integration.status !== 'ready' && <small>Configure provider credentials in the deployment environment. No transactions are simulated.</small>}</div></article>)}</div></>
}


