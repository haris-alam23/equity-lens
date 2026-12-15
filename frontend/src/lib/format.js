// Dates are New York market days, the calendar prices and daily sentiment both use.
const NY = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' })

export const marketDay = (when = new Date()) => NY.format(when)

// The last n calendar days, oldest first, ending today in New York.
export function lastDays(n, today = marketDay()) {
  const end = Date.parse(`${today}T12:00:00Z`)
  return Array.from({ length: n }, (_, i) => new Date(end - (n - 1 - i) * 86400000).toISOString().slice(0, 10))
}

const fmtDay = (iso, opts) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', ...opts })
export const shortDay = (iso) => fmtDay(iso, { month: 'short', day: 'numeric' })
export const longDay = (iso) => fmtDay(iso, { weekday: 'short', month: 'short', day: 'numeric' })

const sign = (v, text) => (Number(text) === 0 ? '' : v > 0 ? '+' : '−') + text
export const signed = (v, digits = 2) => sign(v, Math.abs(v).toFixed(digits))
export const percent = (v) => `${signed(v, 1)}%`

export function ago(ts, now = Date.now()) {
  const mins = Math.max(0, Math.round((now - Date.parse(ts)) / 60000))
  if (mins < 60) return `${mins} min ago`
  const h = Math.round(mins / 60)
  return h === 1 ? '1 hour ago' : `${h} hours ago`
}
