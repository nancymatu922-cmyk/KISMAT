

export function registerDashboardRoutes(api, { pool, config }) {
  api.get('/dashboard', async (req, res) => {
    const organizationId = req.auth.organization_id
    const [customers, products, invoices, revenue, expenses, recentInvoices, settings] = await Promise.all([
      pool.query('SELECT count(*)::int AS count FROM customers WHERE organization_id = $1 AND archived_at IS NULL', [organizationId]),
      pool.query('SELECT count(*)::int AS count, COALESCE(sum(quantity), 0)::int AS units FROM products WHERE organization_id = $1 AND archived_at IS NULL', [organizationId]),
      pool.query(
        `SELECT count(*)::int AS outstanding_count,COALESCE(sum(balance),0)::numeric AS outstanding_total
         FROM (
           SELECT i.id,i.total-COALESCE(sum(p.amount) FILTER (WHERE p.status='completed'),0) AS balance
           FROM invoices i LEFT JOIN payments p ON p.invoice_id=i.id
           WHERE i.organization_id=$1
             AND i.status IN ('sent','overdue')
           GROUP BY i.id
         ) open_invoices WHERE balance>0`,
        [organizationId],
      ),
      pool.query(
        `SELECT COALESCE(sum(total) FILTER (WHERE status IN ('sent','paid')), 0)::numeric AS total
         FROM invoices WHERE organization_id = $1 AND issue_date >= date_trunc('month', now() AT TIME ZONE (SELECT timezone FROM business_settings WHERE organization_id=$1))::date`,
        [organizationId],
      ),
      pool.query(
        `SELECT COALESCE(sum(amount), 0)::numeric AS total
         FROM expenses WHERE organization_id = $1 AND archived_at IS NULL AND incurred_on >= date_trunc('month', now() AT TIME ZONE (SELECT timezone FROM business_settings WHERE organization_id=$1))::date`,
        [organizationId],
      ),
      pool.query(
        `SELECT i.id, i.invoice_number, i.issue_date, i.due_date,
                CASE WHEN i.status='sent' AND i.due_date<(now() AT TIME ZONE (SELECT timezone FROM business_settings WHERE organization_id=$1))::date THEN 'overdue' ELSE i.status END AS status,
                i.total-COALESCE(p.paid,0) AS balance_due,
                c.name AS customer_name
         FROM invoices i JOIN customers c ON c.id = i.customer_id
         LEFT JOIN LATERAL (SELECT sum(amount) AS paid FROM payments WHERE invoice_id=i.id AND status='completed') p ON true
         WHERE i.organization_id = $1 ORDER BY i.created_at DESC LIMIT 6`,
        [organizationId],
      ),
      pool.query('SELECT timezone, currency FROM business_settings WHERE organization_id = $1', [organizationId]),
    ])
    res.json({
      asOf: new Date().toISOString(),
      currency: settings.rows[0]?.currency || 'KES',
      timezone: settings.rows[0]?.timezone || config.businessTimezone,
      stats: {
        customers: customers.rows[0].count,
        products: products.rows[0].count,
        stockUnits: products.rows[0].units,
        outstandingInvoices: invoices.rows[0].outstanding_count,
        outstandingAmount: invoices.rows[0].outstanding_total,
        monthlyRevenue: revenue.rows[0].total,
        monthlyExpenses: expenses.rows[0].total,
      },
      recentInvoices: recentInvoices.rows,
    })
  })
}


