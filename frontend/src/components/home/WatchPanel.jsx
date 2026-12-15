import { useState } from 'react'
import { fetchStock, errorMessage } from '../../api/client'
import { longDay, signed } from '../../lib/format'
import { dailyMap } from '../../lib/dashboard'
import { sentimentColor, toneColor } from '../../lib/sentimentColor'
import Alerts from './Alerts'

function Ribbon({ days, news }) {
  if (!news.data) {
    return <span className={`wc${news.error || news.idle ? ' off' : ' wait'}`} aria-hidden="true">{days.map((d) => <i key={d} />)}</span>
  }
  const byDay = dailyMap(news.data)
  const today = byDay.get(days[days.length - 1])
  return (
    <span className="wc" role="img" aria-label={`Daily news sentiment for 30 days. Today: ${today ? signed(today.avg_score) : 'no news'}.`}>
      {days.map((d) => {
        const v = byDay.get(d)
        return v ? (
          <i key={d} style={{ background: sentimentColor(v.avg_score, true) }} title={`${longDay(d)}: ${signed(v.avg_score)} from ${v.count} headline${v.count === 1 ? '' : 's'}`} />
        ) : (
          <i key={d} className="nn" title={`${longDay(d)}: no news`} />
        )
      })}
    </span>
  )
}

function Row({ row, days, day, active, onPoint, onOpen }) {
  const { ticker, price, news } = row
  const p = price.data
  const v = news.data ? dailyMap(news.data).get(days[day ?? days.length - 1]) : null
  const up = p?.price_change_pct >= 0
  return (
    <button type="button" className="wrow" data-ticker={ticker} data-active={active || undefined}
      onPointerEnter={() => onPoint(ticker)} onFocus={() => onPoint(ticker)} onClick={() => onOpen(ticker)}
      title={`Open ${ticker} in Research`}>
      <span className="wt"><b>{ticker}</b><small>{p?.company_name || (price.error ? 'Price unavailable' : 'Loading…')}</small></span>
      <span className="wp">
        {p && (
          <>
            <b>${p.current_price.toFixed(2)}</b>
            <small className={`mv ${up ? 'up' : 'dn'}`}>{up ? '▲' : '▼'} {Math.abs(p.price_change_pct).toFixed(2)}%</small>
          </>
        )}
      </span>
      <span className="ws" style={{ color: v ? toneColor(v.avg_score, true) : 'var(--panel-mute)' }}
        title={v ? `News score from ${v.count} headline${v.count === 1 ? '' : 's'}` : news.data ? 'No headlines that day' : news.idle ? 'News not scored yet' : undefined}>
        {v ? signed(v.avg_score) : news.data ? '–' : news.idle ? '' : news.error ? '!' : '…'}
      </span>
      <Ribbon days={days} news={news} />
    </button>
  )
}

function AddStock({ watchlist }) {
  const [open, setOpen] = useState(false)
  const [value, setValue] = useState('')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')

  const submit = async (e) => {
    e.preventDefault()
    const t = value.trim().toUpperCase()
    if (!t) return
    if (watchlist.has(t)) return setProblem(`${t} is already on your watchlist.`)
    setBusy(true)
    setProblem('')
    try {
      await fetchStock(t, '3mo') // only real tickers get onto the list
      watchlist.add(t)
      setValue('')
      setOpen(false)
    } catch (err) {
      setProblem(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  if (!open) {
    return (
      <button type="button" className="add" disabled={watchlist.full} onClick={() => setOpen(true)}>
        {watchlist.full ? 'Watchlist is full (20)' : 'Add a stock'}
      </button>
    )
  }
  return (
    <form className="pform" onSubmit={submit}>
      <input autoFocus aria-label="Ticker to add" placeholder="Ticker, e.g. KO" value={value}
        onChange={(e) => setValue(e.target.value)} onKeyDown={(e) => e.key === 'Escape' && setOpen(false)} autoComplete="off" />
      <button type="submit" className="add" disabled={busy}>{busy ? 'Checking…' : 'Add'}</button>
      <button type="button" className="add quiet" onClick={() => { setOpen(false); setProblem('') }}>Cancel</button>
      {problem && <p role="alert" className="problem">{problem}</p>}
    </form>
  )
}

export default function WatchPanel({ rows, shown, days, day, active, onPoint, onOpen, watchlist, retry }) {
  const [editing, setEditing] = useState(false)
  return (
    <aside className="wl" aria-labelledby="watch-title">
      <h2 id="watch-title">Your watchlist</h2>
      <p className="sub">Right column: {day == null ? 'today’s' : 'that day’s'} news score, −1 to +1. Strip: the last 30 days.</p>
      <div className="wrows">
        {shown.map((r) => (
          <div key={r.ticker}>
            <Row row={r} days={days} day={day} active={r.ticker === active} onPoint={onPoint} onOpen={onOpen} />
            {r.price.error && <p className="problem">{r.price.error} <button type="button" onClick={() => retry(r.ticker, 'price')}>Retry price</button></p>}
            {r.news.error && <p className="problem">News: {r.news.error} <button type="button" onClick={() => retry(r.ticker, 'news')}>Retry news</button></p>}
            {editing && <button type="button" className="add quiet" onClick={() => watchlist.remove(r.ticker)}>Remove {r.ticker}</button>}
          </div>
        ))}
      </div>
      {rows.length === 0 && <p className="empty">Your watchlist is empty. Add a stock to see it here.</p>}
      {rows.length > 0 && shown.length === 0 && <p className="empty">No stock on your watchlist matches that. Press Enter to look it up.</p>}
      <div className="flex flex-wrap items-start gap-2">
        <AddStock watchlist={watchlist} />
        {rows.length > 0 && (
          <button type="button" className="add quiet" aria-pressed={editing} onClick={() => setEditing((v) => !v)}>
            {editing ? 'Done' : 'Remove stocks'}
          </button>
        )}
      </div>
      <Alerts rows={rows} today={days[days.length - 1]} />
    </aside>
  )
}
