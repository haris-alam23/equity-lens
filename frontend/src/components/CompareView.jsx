import { useState } from 'react'
import { useCompare } from '../hooks/useCompare'
import OverviewChart from './home/OverviewChart'
import { ErrorCard } from './StateCard'
import { alignPrices, dailyMap, DAYS } from '../lib/dashboard'
import { lastDays, longDay, shortDay, signed, percent, marketDay } from '../lib/format'
import { sentimentColor, toneColor } from '../lib/sentimentColor'

const MAX = 3

function periodReturn(prices) {
  if (!prices || prices.length < 2) return null
  return (prices[prices.length - 1].close / prices[0].close - 1) * 100
}

// One 30-day news strip per stock, on the same days so they can be read against each other.
function NewsStrips({ tickers, results }) {
  const [day, setDay] = useState(null)
  const days = lastDays(DAYS)
  const d = day ?? DAYS - 1
  const rows = tickers.map((t) => ({ ticker: t, news: results[t].data.sentiment, error: results[t].errors.sentiment }))
  const describe = (r) => {
    if (!r.news) return r.error ? 'unavailable' : 'loading…'
    const v = dailyMap(r.news).get(days[d])
    return v ? signed(v.avg_score) : 'no news'
  }
  const move = (i) => setDay(Math.max(0, Math.min(DAYS - 1, i)))
  const keys = (e) => {
    const next = { ArrowLeft: d - 1, ArrowRight: d + 1, Home: 0, End: DAYS - 1 }[e.key]
    if (next === undefined) return
    e.preventDefault()
    move(next)
  }

  return (
    <div className="chart">
      <div className="read">
        <b>{day == null ? 'Today, ' : ''}{longDay(days[d])}</b>
        {rows.map((r) => <span key={r.ticker}>{r.ticker} <b className="text-ink">{describe(r)}</b></span>)}
      </div>
      <div
        className="scrub strips"
        role="slider"
        tabIndex={0}
        aria-label="Day shown on the news strips"
        aria-valuemin={0}
        aria-valuemax={DAYS - 1}
        aria-valuenow={d}
        aria-valuetext={`${longDay(days[d])}: ${rows.map((r) => `${r.ticker} ${describe(r)}`).join(', ')}`}
        onPointerLeave={() => setDay(null)}
        onKeyDown={keys}
        onBlur={() => setDay(null)}
      >
        {rows.map((r) => {
          const byDay = dailyMap(r.news)
          return (
            <div key={r.ticker} className="strip">
              <b>{r.ticker}</b>
              <div
                className={`ribbon${r.news ? '' : r.error ? ' off' : ' wait'}`}
                onPointerMove={(e) => {
                  const box = e.currentTarget.getBoundingClientRect()
                  move(Math.floor(((e.clientX - box.left) / box.width) * DAYS))
                }}
              >
                {days.map((iso, i) => {
                  const v = byDay.get(iso)
                  const on = day != null && i === d ? ' on' : ''
                  return v
                    ? <i key={iso} className={on} style={{ background: sentimentColor(v.avg_score) }} />
                    : <i key={iso} className={(r.news ? 'nn' : '') + on} />
                })}
              </div>
            </div>
          )
        })}
      </div>
      <div className="ends plain strip-ends"><span>{shortDay(days[0])}</span><span>{shortDay(days[DAYS - 1])}</span></div>
      <div className="key"><span className="scale">Negative<i />Positive<span className="ml-3"><span className="nn-sw" /> No news</span></span></div>
      {rows.some((r) => r.news?.missing_sources?.length) && (
        <p className="mt-2 text-sm text-neg">
          A news source didn’t answer for {rows.filter((r) => r.news?.missing_sources?.length).map((r) => r.ticker).join(', ')}, so those rest on fewer headlines than usual.
        </p>
      )}
    </div>
  )
}

export default function CompareView({ watchlist, initial }) {
  const { tickers, results, run } = useCompare()
  const [input, setInput] = useState('')
  const [picked, setPicked] = useState(initial ? [initial] : [])
  const [pointed, setPointed] = useState(null)
  const [day, setDay] = useState(null)

  const addPicked = (t) => setPicked((p) => (p.includes(t) || p.length >= MAX ? p : [...p, t]))
  const submit = (e) => {
    e.preventDefault()
    const t = input.trim().toUpperCase()
    if (t) addPicked(t)
    setInput('')
  }
  const loading = tickers.some((t) => Object.values(results[t]?.loading || {}).some(Boolean))
  const full = picked.length >= MAX
  const suggestions = watchlist.list.filter((t) => !picked.includes(t))

  // Errors are spelled out once per data source (showError); other rows of that source show a dash.
  const cell = (t, key, render, showError = false) => {
    const r = results[t]
    if (!r) return '–'
    if (r.loading[key]) return <span className="text-mute">loading…</span>
    if (r.errors[key]) return showError ? <span className="text-neg text-sm">{r.errors[key]}</span> : '–'
    return r.data[key] ? render(r.data[key]) : '–'
  }
  const pc = (v) => `${(v * 100).toFixed(1)}%`
  const rows = [
    ['Price', (t) => cell(t, 'stock', (s) => `$${s.current_price.toFixed(2)}`, true)],
    ['Last trading day', (t) => cell(t, 'stock', (s) => <span style={{ color: s.price_change_pct >= 0 ? 'var(--pos)' : 'var(--neg)' }}>{signed(s.price_change_pct)}%</span>)],
    ['3-month change', (t) => cell(t, 'stock', (s) => { const r = periodReturn(s.prices); return r == null ? '–' : percent(r) })],
    ['Market size', (t) => cell(t, 'stock', (s) => s.stats?.market_cap ?? '–')],
    ['Price to profit (P/E)', (t) => cell(t, 'stock', (s) => s.stats?.pe_ratio ?? '–')],
    ['News score, 30 days', (t) => cell(t, 'sentiment', (s) => (s.count === 0 ? <span className="text-mute text-sm">{s.message}</span> : (
      <><span style={{ color: toneColor(s.avg_score) }}>{signed(s.avg_score)}</span> <small>{s.count} headlines</small></>
    )), true)],
    ['Good / bad headlines', (t) => cell(t, 'sentiment', (s) => (s.count === 0 ? '–' : `${s.pct_positive.toFixed(0)}% / ${s.pct_negative.toFixed(0)}%`))],
    ['Model accuracy', (t) => cell(t, 'prediction', (p) => pc(p.evaluation.accuracy), true)],
    ['Guessing the usual way', (t) => cell(t, 'prediction', (p) => pc(p.evaluation.baseline_accuracy))],
    ['Model verdict', (t) => cell(t, 'prediction', (p) => (
      <span className="text-sm">{p.evaluation.has_edge ? 'Beats guessing' : 'No better than guessing'} <small>over {p.evaluation.test_days.toLocaleString()} days</small></span>
    ))],
  ]

  // Chart days run from the first price in the 3-month window to today.
  const first = tickers.map((t) => results[t]?.data.stock?.prices[0]?.date).filter(Boolean).sort()[0]
  const span = first ? Math.round((Date.parse(marketDay()) - Date.parse(first)) / 86400000) + 1 : 0
  const days = lastDays(span)
  const series = tickers.flatMap((t) => {
    const prices = results[t]?.data.stock?.prices
    const aligned = prices && span && alignPrices(prices, days)
    return aligned ? [{ ticker: t, ...aligned }] : []
  })
  const active = tickers.includes(pointed) ? pointed : tickers[0]
  const priceWait = tickers.some((t) => results[t]?.loading.stock)

  return (
    <>
      <p className="text-mute">Put two or three stocks side by side.</p>
      <form className="rsearch" onSubmit={submit}>
        <input value={input} onChange={(e) => setInput(e.target.value)} aria-label="Ticker to add to the comparison"
          placeholder={full ? 'Three is the limit' : 'Add a ticker'} disabled={full} spellCheck={false} autoComplete="off" />
        {input.trim() && <button type="submit" className="btn-solid">Add</button>}
      </form>
      <div className="rtry">
        {picked.length === 0 ? 'Nothing picked yet.' : 'Comparing'}
        {picked.map((t) => (
          <button key={t} type="button" className="chip" aria-pressed="true" aria-label={`Remove ${t}`} onClick={() => setPicked((p) => p.filter((x) => x !== t))}>
            {t} <span aria-hidden="true">×</span>
          </button>
        ))}
      </div>
      {suggestions.length > 0 && (
        <div className="rtry">
          From your watchlist
          {suggestions.map((t) => <button key={t} type="button" className="chip" disabled={full} onClick={() => addPicked(t)}>{t}</button>)}
        </div>
      )}
      <button type="button" className="btn-solid mt-5" onClick={() => run(picked)} disabled={picked.length < 2 || loading}>
        {loading ? 'Comparing…' : 'Compare'}
      </button>
      {picked.length < 2 && <span className="ml-3 text-sm text-mute">Pick at least two.</span>}

      {tickers.length === 1 && <p role="alert" className="mt-4 text-neg">Those were the same ticker. Add a different one.</p>}

      {tickers.length >= 2 && (
        <>
          <h2 className="mh3">Price change over 3 months</h2>
          {tickers.filter((t) => results[t]?.errors.stock).map((t) => (
            <div key={t} className="mt-3"><ErrorCard title={t} message={results[t].errors.stock} /></div>
          ))}
          {priceWait ? (
            <div className="shimmer mt-5 h-80 rounded-3xl" role="status" aria-label="Loading prices" />
          ) : series.length > 0 ? (
            <OverviewChart days={days} series={series} active={active} day={day} onDay={setDay} period="3 months" />
          ) : null}

          <h2 className="mh3">News mood, last 30 days</h2>
          <NewsStrips tickers={tickers} results={results} />

          <h2 className="mh3">Side by side</h2>
          <table className="cmp">
            <thead>
              <tr>
                <td />
                {tickers.map((t) => (
                  <th key={t} scope="col">
                    <button type="button" aria-pressed={t === active} title={`Highlight ${t} on the chart`}
                      onClick={() => setPointed(t)} onPointerEnter={() => setPointed(t)} onFocus={() => setPointed(t)}>
                      {t}
                    </button>
                    <small>{results[t]?.data.stock?.company_name || ''}</small>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map(([label, render]) => (
                <tr key={label}>
                  <th scope="row">{label}</th>
                  {tickers.map((t) => <td key={t}>{render(t)}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </>
  )
}
