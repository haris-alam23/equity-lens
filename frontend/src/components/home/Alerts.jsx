import { useState } from 'react'
import { signed } from '../../lib/format'
import { dailyMap } from '../../lib/dashboard'

// Alerts live in this browser and are checked against the data on screen. No email, no push.
const KEY = 'equitylens_alerts'
const TYPES = {
  news_below: { label: 'news today below', start: '-0.40' },
  price_above: { label: 'price above', start: '' },
  price_below: { label: 'price below', start: '' },
}

function load() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || '[]')
    return Array.isArray(v) ? v.filter((a) => a && TYPES[a.type] && Number.isFinite(a.value)) : []
  } catch {
    return []
  }
}

const show = (type, v) => (type === 'news_below' ? signed(v) : `$${v.toFixed(2)}`)

function check(alert, row, today) {
  if (!row) return { state: 'not on your watchlist, so not checked' }
  if (alert.type === 'news_below') {
    if (!row.news.data) return { state: row.news.error ? 'news unavailable' : 'checking…' }
    const d = dailyMap(row.news.data).get(today)
    if (!d) return { state: 'no news today' }
    return { fired: d.avg_score < alert.value, state: `now ${signed(d.avg_score)}` }
  }
  const price = row.price.data?.current_price
  if (price == null) return { state: row.price.error ? 'price unavailable' : 'checking…' }
  return { fired: alert.type === 'price_above' ? price > alert.value : price < alert.value, state: `now $${price.toFixed(2)}` }
}

export default function Alerts({ rows, today }) {
  const [alerts, setAlerts] = useState(load)
  const [form, setForm] = useState(null)

  const save = (next) => {
    setAlerts(next)
    try {
      localStorage.setItem(KEY, JSON.stringify(next))
    } catch {}
  }

  const submit = (e) => {
    e.preventDefault()
    const value = Number(form.value)
    if (form.value === '' || !Number.isFinite(value)) return
    save([...alerts, { id: Date.now(), ticker: form.ticker, type: form.type, value }])
    setForm(null)
  }

  return (
    <>
      <h3>Alerts</h3>
      <p className="sub">Saved in this browser and checked only while this page is open. No email or push.</p>
      {alerts.length > 0 && (
        <ul className="alerts">
          {alerts.map((a) => {
            const r = check(a, rows.find((x) => x.ticker === a.ticker), today)
            return (
              <li key={a.id} className={r.fired ? 'fired' : ''}>
                <i aria-hidden="true" />
                <span>{a.ticker} {TYPES[a.type].label} {show(a.type, a.value)}<small>{r.fired ? 'Triggered, ' : ''}{r.state}</small></span>
                <button type="button" aria-label={`Delete alert: ${a.ticker} ${TYPES[a.type].label} ${show(a.type, a.value)}`} onClick={() => save(alerts.filter((x) => x.id !== a.id))}>×</button>
              </li>
            )
          })}
        </ul>
      )}
      {form ? (
        <form className="pform" onSubmit={submit}>
          <select aria-label="Stock" value={form.ticker} onChange={(e) => setForm({ ...form, ticker: e.target.value })}>
            {rows.map((r) => <option key={r.ticker}>{r.ticker}</option>)}
          </select>
          <select aria-label="Condition" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value, value: TYPES[e.target.value].start })}>
            {Object.entries(TYPES).map(([id, t]) => <option key={id} value={id}>{t.label}</option>)}
          </select>
          <input aria-label="Value" type="number" step="0.01" required value={form.value} onChange={(e) => setForm({ ...form, value: e.target.value })} />
          <button type="submit" className="add">Save</button>
          <button type="button" className="add quiet" onClick={() => setForm(null)}>Cancel</button>
        </form>
      ) : (
        rows.length > 0 && (
          <button type="button" className="add" onClick={() => setForm({ ticker: rows[0].ticker, type: 'news_below', value: TYPES.news_below.start })}>
            New alert
          </button>
        )
      )}
    </>
  )
}
