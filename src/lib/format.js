

export function currency(amount, code = 'KES') {
  return new Intl.NumberFormat('en-KE', {
    style: 'currency',
    currency: code,
    minimumFractionDigits: 2,
  }).format(Number(amount || 0))
}

export function localDate(value, timezone = 'Africa/Nairobi') {
  if (!value) return '—'
  const dateOnly = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
  const date = new Date(dateOnly ? `${value}T00:00:00.000Z` : value)
  return new Intl.DateTimeFormat('en-KE', { dateStyle: 'medium', timeZone: dateOnly ? 'UTC' : timezone }).format(date)
}

export function dateInTimezone(timezone = 'UTC', value = new Date()) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(value).map(({ type, value: part }) => [type, part]))
  return `${parts.year}-${parts.month}-${parts.day}`
}

export const timezones = ['UTC', ...((Intl.supportedValuesOf?.('timeZone') || []).filter((timezone) => timezone !== 'UTC'))]
