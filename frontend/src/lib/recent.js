// Recently viewed tickers, kept in this browser.
const KEY = 'equitylens_recent'
const MAX = 6

export function loadRecent() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || '[]')
    return Array.isArray(v) ? v.filter((t) => typeof t === 'string') : []
  } catch {
    return []
  }
}

export function saveRecent(list) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list))
  } catch {}
}

export const withRecent = (list, ticker) => [ticker, ...list.filter((t) => t !== ticker)].slice(0, MAX)
