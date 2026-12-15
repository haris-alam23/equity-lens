// Alerts live in this browser and are checked against the data on screen. No email, no push.
const KEY = 'equitylens_alerts'

export const ALERT_TYPES = {
  news_below: { label: 'news today below', start: '-0.40' },
  price_above: { label: 'price above', start: '' },
  price_below: { label: 'price below', start: '' },
}

export function loadAlerts() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || '[]')
    return Array.isArray(v) ? v.filter((a) => a && ALERT_TYPES[a.type] && Number.isFinite(a.value)) : []
  } catch {
    return []
  }
}

export function saveAlerts(list) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list))
  } catch {}
}
