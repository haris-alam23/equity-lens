// Pure functions that turn API responses into what Home shows.
import { marketDay, signed } from './format'

export const DAYS = 30

// One value per calendar day: the last close on or before it. Weekends keep the previous close.
export function alignPrices(prices, days) {
  let i = 0
  let close = null
  const traded = new Set(prices.map((p) => p.date))
  const out = days.map((day) => {
    while (i < prices.length && prices[i].date <= day) close = prices[i++].close
    return close
  })
  const base = out.find((c) => c != null)
  if (base == null) return null
  return {
    close: out,
    pct: out.map((c) => (c == null ? 0 : (c / base - 1) * 100)),
    closed: days.map((d) => !traded.has(d)),
  }
}

export const dailyMap = (news) => new Map((news?.daily || []).map((d) => [d.date, d]))

// The story of the day: whose news today is furthest below its own earlier average.
export function storyOfTheDay(rows, today = marketDay()) {
  const moves = []
  for (const r of rows) {
    const daily = r.news?.daily || []
    const now = daily.find((d) => d.date === today)
    const before = daily.filter((d) => d.date < today)
    if (!now || before.length < 3) continue
    const usual = before.reduce((a, d) => a + d.avg_score, 0) / before.length
    moves.push({ name: r.name, today: now.avg_score, count: now.count, usual, delta: now.avg_score - usual })
  }
  if (!moves.length) return { text: 'Not enough headlines yet today to say whose news changed.' }
  const worst = moves.reduce((a, b) => (b.delta < a.delta ? b : a))
  if (worst.delta > -0.2) return { text: 'No stock on your list has news much worse than its usual today.' }
  return {
    who: worst.name,
    ticker: rows.find((r) => r.name === worst.name)?.ticker,
    text: ` has the sharpest drop in news today: ${signed(worst.today)} from ${worst.count} headline${worst.count === 1 ? '' : 's'}, against ${signed(worst.usual)} on earlier days.`,
  }
}

export function recentHeadlines(rows, limit = 6, now = Date.now()) {
  const seen = new Set()
  return rows
    .flatMap((r) => (r.news?.headlines || []).map((h) => ({ ...h, ticker: r.ticker })))
    .filter((h) => {
      const age = now - Date.parse(h.published_at)
      const key = h.url || h.title
      if (!(age >= 0 && age <= 86400000) || seen.has(key)) return false
      seen.add(key)
      return true
    })
    .sort((a, b) => Math.abs(b.score) - Math.abs(a.score))
    .slice(0, limit)
}

// Push overlapping end labels apart (positions in pixels), keeping them inside the plot.
export function spread(ys, gap, height) {
  const order = ys.map((y, i) => ({ y, i })).sort((a, b) => a.y - b.y)
  for (let k = 1; k < order.length; k++) order[k].y = Math.max(order[k].y, order[k - 1].y + gap)
  for (let k = order.length - 1, max = height; k >= 0; k--) {
    order[k].y = Math.min(order[k].y, max)
    max = order[k].y - gap
  }
  const out = []
  for (const o of order) out[o.i] = o.y
  return out
}
