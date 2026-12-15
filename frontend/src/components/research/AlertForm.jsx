import { useState } from 'react'
import { ALERT_TYPES, loadAlerts, saveAlerts } from '../../lib/alerts'

export default function AlertForm({ ticker, watchlist, onDone }) {
  const [type, setType] = useState('news_below')
  const [value, setValue] = useState(ALERT_TYPES.news_below.start)
  const blocked = !watchlist.has(ticker) && watchlist.full

  const submit = (e) => {
    e.preventDefault()
    const v = Number(value)
    if (value === '' || !Number.isFinite(v)) return
    watchlist.add(ticker) // alerts are only checked for watchlist stocks
    saveAlerts([...loadAlerts(), { id: Date.now(), ticker, type, value: v }])
    onDone(`Alert saved for ${ticker}. It shows on Home.`)
  }

  return (
    <form className="aform" onSubmit={submit}>
      <span className="font-semibold">Alert me on Home when {ticker}</span>
      <select aria-label="Condition" value={type} onChange={(e) => { setType(e.target.value); setValue(ALERT_TYPES[e.target.value].start) }}>
        {Object.entries(ALERT_TYPES).map(([id, t]) => <option key={id} value={id}>{t.label}</option>)}
      </select>
      <input aria-label="Value" type="number" step="0.01" required autoFocus value={value} onChange={(e) => setValue(e.target.value)} />
      <button type="submit" className="btn-solid" disabled={blocked}>Save</button>
      <button type="button" className="chip" onClick={() => onDone('')}>Cancel</button>
      <p className="w-full text-sm text-mute">
        {blocked
          ? 'Your watchlist is full (20). Remove a stock first.'
          : 'Also adds the stock to your watchlist. Checked while Home is open and visible, every few minutes. No pop-up, email or push.'}
      </p>
    </form>
  )
}
