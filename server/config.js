export function loadConfig(env = process.env) {
  const required = ['DATABASE_URL', 'SESSION_SECRET']
  const missing = required.filter((name) => !env[name])
  if (missing.length) {
    throw new Error(`Missing required environment variables: ${missing.join(', ')}`)
  }
  if (env.SESSION_SECRET.length < 32) {
    throw new Error('SESSION_SECRET must contain at least 32 characters')
  }

  const port = Number(env.PORT || 3001)
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('PORT must be a valid TCP port')
  }
  if ((env.BUSINESS_CURRENCY || 'KES') !== 'KES') {
    throw new Error('BUSINESS_CURRENCY must be KES.')
  }
  const businessTimezone = env.BUSINESS_TIMEZONE || 'Africa/Nairobi'
  try {
    new Intl.DateTimeFormat('en', { timeZone: businessTimezone })
  } catch {
    throw new Error('BUSINESS_TIMEZONE must be a valid IANA timezone.')
  }

  return {
    appOrigin: env.APP_ORIGIN || 'http://localhost:5173',
    businessCurrency: env.BUSINESS_CURRENCY || 'KES',
    businessTimezone,
    databaseUrl: env.DATABASE_URL,
    databaseSsl: env.DATABASE_SSL === 'true',
    etimsStatus: 'requires_kra_onboarding',
    mpesa: {
      callbackSecret: env.MPESA_CALLBACK_SECRET,
      consumerKey: env.MPESA_CONSUMER_KEY,
      consumerSecret: env.MPESA_CONSUMER_SECRET,
      environment: env.MPESA_ENV || 'sandbox',
      passkey: env.MPESA_PASSKEY,
      shortcode: env.MPESA_SHORTCODE,
      callbackUrl: env.MPESA_CALLBACK_URL,
    },
    nodeEnv: env.NODE_ENV || 'development',
    port,
    sessionCookieSecure: env.SESSION_COOKIE_SECURE === 'true',
    sessionSecret: env.SESSION_SECRET,
    smtp: {
      from: env.SMTP_FROM,
      host: env.SMTP_HOST,
      password: env.SMTP_PASSWORD,
      port: Number(env.SMTP_PORT || 587),
      secure: env.SMTP_SECURE === 'true',
      user: env.SMTP_USER,
    },
  }
}
