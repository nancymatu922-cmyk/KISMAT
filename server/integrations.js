import nodemailer from 'nodemailer'

export function darajaTimestamp(date = new Date()) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en', {
      timeZone: 'Africa/Nairobi',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(date).map(({ type, value }) => [type, value]),
  )
  return `${parts.year}${parts.month}${parts.day}${parts.hour}${parts.minute}${parts.second}`
}

export function integrationStatus(config) {
  const emailConfigured = Boolean(
    config.smtp.host && config.smtp.user && config.smtp.password && config.smtp.from,
  )
  const mpesaConfigured = Boolean(
    config.mpesa.consumerKey &&
      config.mpesa.consumerSecret &&
      config.mpesa.shortcode &&
      config.mpesa.passkey &&
      config.mpesa.callbackSecret &&
      config.mpesa.callbackUrl,
  ) && /^https:\/\//i.test(config.mpesa.callbackUrl || '')

  return [
    { id: 'email', name: 'Email delivery', status: emailConfigured ? 'ready' : 'not_configured' },
    { id: 'mpesa', name: 'M-Pesa', status: mpesaConfigured ? 'ready' : 'not_configured' },
    { id: 'etims', name: 'KRA eTIMS', status: config.etimsStatus },
  ]
}

export async function requestMpesaStk(config, { phone, amount, reference, description }) {
  const host = config.mpesa.environment === 'production'
    ? 'https://api.safaricom.co.ke'
    : 'https://sandbox.safaricom.co.ke'
  const credentials = Buffer.from(`${config.mpesa.consumerKey}:${config.mpesa.consumerSecret}`).toString('base64')
  const authResponse = await fetch(`${host}/oauth/v1/generate?grant_type=client_credentials`, {
    headers: { Authorization: `Basic ${credentials}` },
    signal: AbortSignal.timeout(10000),
  })
  if (!authResponse.ok) throw new Error('M-Pesa authentication failed. Verify the configured Daraja credentials.')
  const auth = await authResponse.json()
  if (!auth.access_token) throw new Error('M-Pesa authentication returned no access token.')

  const timestamp = darajaTimestamp()
  const password = Buffer.from(`${config.mpesa.shortcode}${config.mpesa.passkey}${timestamp}`).toString('base64')
  const callbackUrl = `${config.mpesa.callbackUrl.replace(/\/+$/, '')}/${encodeURIComponent(config.mpesa.callbackSecret)}`
  const response = await fetch(`${host}/mpesa/stkpush/v1/processrequest`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${auth.access_token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      BusinessShortCode: config.mpesa.shortcode,
      Password: password,
      Timestamp: timestamp,
      TransactionType: 'CustomerPayBillOnline',
      Amount: amount,
      PartyA: phone,
      PartyB: config.mpesa.shortcode,
      PhoneNumber: phone,
      CallBackURL: callbackUrl,
      AccountReference: reference.slice(0, 12),
      TransactionDesc: description.slice(0, 13),
    }),
    signal: AbortSignal.timeout(15000),
  })
  const result = await response.json().catch(() => ({}))
  if (!response.ok || result.ResponseCode !== '0' || !result.CheckoutRequestID) {
    throw new Error(result.errorMessage || 'M-Pesa could not start the payment request.')
  }
  return {
    checkoutRequestId: result.CheckoutRequestID,
    merchantRequestId: result.MerchantRequestID,
    customerMessage: result.CustomerMessage,
  }
}

export async function sendInvoiceEmail(config, { recipient, invoice, items, businessName }) {
  const status = integrationStatus(config).find((item) => item.id === 'email')
  if (status.status !== 'ready') {
    const error = new Error('Email delivery is not configured. Set the SMTP environment variables.')
    error.status = 503
    throw error
  }

  const transport = nodemailer.createTransport({
    host: config.smtp.host,
    port: config.smtp.port,
    secure: config.smtp.secure,
    auth: { user: config.smtp.user, pass: config.smtp.password },
    disableFileAccess: true,
    disableUrlAccess: true,
  })
  const escapeHtml = (value) =>
    String(value).replace(/[&<>"']/g, (character) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    })[character])

  const itemRows = items.map((item) =>
    `<tr><td>${escapeHtml(item.description)}</td><td>${item.quantity}</td><td>KSh ${Number(item.line_total).toLocaleString('en-KE', { minimumFractionDigits: 2 })}</td></tr>`,
  ).join('')

  await transport.sendMail({
    from: config.smtp.from,
    to: recipient,
    subject: `Invoice ${invoice.invoice_number} from ${businessName}`,
    text: `${businessName} invoice ${invoice.invoice_number}: KSh ${Number(invoice.total).toLocaleString('en-KE', { minimumFractionDigits: 2 })}`,
    html: `<main><h1>${escapeHtml(businessName)}</h1><p>Invoice ${escapeHtml(invoice.invoice_number)}</p><table><thead><tr><th>Item</th><th>Qty</th><th>Amount</th></tr></thead><tbody>${itemRows}</tbody></table><p>Total: KSh ${Number(invoice.total).toLocaleString('en-KE', { minimumFractionDigits: 2 })}</p></main>`,
  })
}
