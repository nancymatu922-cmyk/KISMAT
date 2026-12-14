import { dateSchema, validate } from '../lib/validation.js'

export function registerReportsRoutes(api, { pool, config }) {
  api.get('/reports/summary', async (req, res) => {
    const from = req.query.from ? validate(dateSchema, req.query.from) : null
    const to = req.query.to ? validate(dateSchema, req.query.to) : null
    if (from && to && from > to) return res.status(400).json({ error: 'The start date must be before the end date.' })
    const [revenue, expenses, invoiceStatuses] = await Promise.all([
      pool.query(
        `SELECT COALESCE(sum(total),0)::numeric AS total,count(*)::int AS count
         FROM invoices WHERE organization_id=$1 AND status IN ('sent','paid')
         AND ($2::date IS NULL OR issue_date >= $2)
         AND ($3::date IS NULL OR issue_date <= $3)`,
        [req.auth.organization_id, from, to],
      ),
      pool.query(
        `SELECT COALESCE(sum(amount),0)::numeric AS total,count(*)::int AS count
         FROM expenses WHERE organization_id=$1 AND archived_at IS NULL
         AND ($2::date IS NULL OR incurred_on >= $2)
         AND ($3::date IS NULL OR incurred_on <= $3)`,
        [req.auth.organization_id, from, to],
      ),
      pool.query(
        `SELECT CASE WHEN i.status='sent' AND i.due_date<(now() AT TIME ZONE (SELECT timezone FROM business_settings WHERE organization_id=$1))::date THEN 'overdue' ELSE i.status END AS status,
                count(*)::int AS count,
                COALESCE(sum(CASE WHEN i.status IN ('sent','overdue') THEN i.total-COALESCE(p.paid,0) ELSE i.total END),0)::numeric AS amount
         FROM invoices i
         LEFT JOIN LATERAL (SELECT sum(amount) AS paid FROM payments WHERE invoice_id=i.id AND status='completed') p ON true
         WHERE i.organization_id=$1
         GROUP BY CASE WHEN i.status='sent' AND i.due_date<(now() AT TIME ZONE (SELECT timezone FROM business_settings WHERE organization_id=$1))::date THEN 'overdue' ELSE i.status END
         ORDER BY status`,
        [req.auth.organization_id],
      ),
    ])
    res.json({
      from,
      to,
      currency: config.businessCurrency,
      revenue: revenue.rows[0],
      expenses: expenses.rows[0],
      net: (Number(revenue.rows[0].total) - Number(expenses.rows[0].total)).toFixed(2),
      invoiceStatuses: invoiceStatuses.rows,
    })
  })
}


