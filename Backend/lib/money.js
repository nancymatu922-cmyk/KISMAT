export function normalizedEmail(email) {
  return email.trim().toLowerCase()
}

export function decimalToCents(value) {
  return Math.round(value * 100)
}

export function centsToDecimal(cents) {
  return (cents / 100).toFixed(2)
}
