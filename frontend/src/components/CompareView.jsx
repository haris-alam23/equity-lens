import { useState } from 'react'
import { LineChart, Line, XAxis, YAxis, Tooltip, ReferenceLine, Legend, ResponsiveContainer } from 'recharts'
import { useCompare } from '../hooks/useCompare'
import LoadingCard from './LoadingCard'
import { EmptyCard } from './StateCard'
import Watchlist from './Watchlist'

const COLORS = ['var(--ink)', 'var(--pos)', 'var(--teal)']
const MAX = 3
const sign = (n) => (n > 0 ? '+' : '')
const dash = <span className="text-mute">—</span>

function periodReturn(prices) {
  if (!prices || prices.length < 2) return null
  return ((prices[prices.length - 1].close / prices[0].close) - 1) * 100
}

function Cell({ r, children }) {
  return <td className="py-2 pr-4 align-top text-sm font-mono text-ink">{children}</td>
}

function Row({ label, tickers, render, hint }) {
  return (
    <tr className="border-t border-line">
      <th className="py-2 pr-4 text-left align-top text-xs font-normal text-mute whitespace-nowrap">
        {label}
        {hint && <span className="block text-mute">{hint}</span>}
      </th>
      {tickers.map((t) => <Cell key={t}>{render(t)}</Cell>)}
    </tr>
  )
}

function rebasedSeries(tickers, results) {
  const dates = new Set()
  tickers.forEach((t) => results[t]?.data.stock?.prices.forEach((p) => dates.add(p.date)))
  const base = {}
  tickers.forEach((t) => { base[t] = results[t]?.data.stock?.prices[0]?.close })
  const map = new Map([...dates].sort().map((d) => [d, { date: d }]))
  tickers.forEach((t) => results[t]?.data.stock?.prices.forEach((p) => { map.get(p.date)[t] = +((p.close / base[t]) * 100).toFixed(2) }))
  return [...map.values()]
}

function sentimentSeries(tickers, results) {
  const map = new Map()
  tickers.forEach((t) => results[t]?.data.sentiment?.daily.forEach((d) => {
    if (!map.has(d.date)) map.set(d.date, { date: d.date })
    map.get(d.date)[t] = d.avg_score
  }))
  return [...map.values()].sort((a, b) => a.date.localeCompare(b.date))
}

function Chart({ title, note, data, tickers, domain, ref0, loading }) {
  if (loading) return <LoadingCard title={`Loading ${title.toLowerCase()}…`} />
  if (!data.length) return <EmptyCard title={title} message="No data to draw for these tickers." />
  return (
    <div className="card">
      <h3 className="text-xs font-semibold tracking-widest uppercase mb-1" style={{ color: 'var(--accent)' }}>{title}</h3>
      <p className="text-xs text-mute mb-3">{note}</p>
      <ResponsiveContainer width="100%" height={240}>
        <LineChart data={data} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
          <XAxis dataKey="date" tick={{ fill: 'var(--mute)', fontSize: 10 }} tickFormatter={(d) => d.slice(5)} axisLine={false} tickLine={false} minTickGap={28} />
          <YAxis domain={domain} tick={{ fill: 'var(--mute)', fontSize: 10 }} axisLine={false} tickLine={false} width={36} />
          {ref0 != null && <ReferenceLine y={ref0} stroke="var(--line)" />}
          <Tooltip contentStyle={{ background: 'var(--ground)', border: '1px solid var(--line)', borderRadius: 6, fontSize: 12 }} />
          <Legend wrapperStyle={{ fontSize: 12 }} />
          {tickers.map((t, i) => (
            <Line key={t} dataKey={t} stroke={COLORS[i]} strokeWidth={2} dot={domain[0] === -1 ? { r: 2 } : false} connectNulls />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </div>
  )
}

export default function CompareView({ watchlist, initial }) {
  const { tickers, results, run } = useCompare()
  const [input, setInput] = useState('')
  const [picked, setPicked] = useState(initial ? [initial] : [])

  const addPicked = (t) => setPicked((p) => (p.includes(t) || p.length >= MAX ? p : [...p, t]))
  const submitInput = (e) => {
    e.preventDefault()
    const t = input.trim().toUpperCase()
    if (t) addPicked(t)
    setInput('')
  }
  const loading = tickers.some((t) => Object.values(results[t]?.loading || {}).some(Boolean))

  // Errors are spelled out once per data source (showError); other rows of that source show a dash.
  const cell = (t, key, render, showError = false) => {
    const r = results[t]
    if (!r) return dash
    if (r.loading[key]) return <span className="text-mute">loading…</span>
    if (r.errors[key]) return showError ? <span className="text-xs text-neg font-sans">{r.errors[key]}</span> : dash
    return r.data[key] ? render(r.data[key]) : dash
  }

  return (
    <div className="space-y-6">
      <div className="card">
        <h3 className="text-xs font-semibold tracking-widest uppercase mb-3" style={{ color: 'var(--accent)' }}>
          Compare up to {MAX} tickers
        </h3>
        <form onSubmit={submitInput} className="flex gap-2 mb-3">
          <input
            value={input}
            onChange={(e) => setInput(e.target.value.toUpperCase())}
            placeholder="Add a ticker (e.g. MSFT)"
            aria-label="Ticker to add to comparison"
            disabled={picked.length >= MAX}
            className="flex-1 rounded-lg px-3 py-2 text-sm font-mono"
            style={{ background: 'var(--ground)', border: '1px solid var(--line)', color: 'white' }}
            spellCheck={false}
            autoComplete="off"
          />
          <button type="submit" disabled={!input.trim() || picked.length >= MAX} className="px-4 py-2 rounded-lg text-sm text-ink disabled:opacity-40" style={{ border: '1px solid var(--line)' }}>
            Add
          </button>
        </form>
        <div className="flex flex-wrap items-center gap-2 mb-4 min-h-[28px]">
          {picked.length === 0 && <span className="text-xs text-mute">Pick 2 or 3 tickers, typed above or from your watchlist.</span>}
          {picked.map((t, i) => (
            <span key={t} className="inline-flex items-center rounded-md text-xs font-mono" style={{ border: `1px solid ${COLORS[i]}`, color: COLORS[i] }}>
              <span className="px-2 py-1">{t}</span>
              <button onClick={() => setPicked((p) => p.filter((x) => x !== t))} aria-label={`Remove ${t}`} className="px-1.5 py-1 opacity-70 hover:opacity-100">×</button>
            </span>
          ))}
        </div>
        <button
          onClick={() => run(picked)}
          disabled={picked.length < 2 || loading}
          className="px-5 py-2 rounded-lg text-sm font-semibold text-white disabled:opacity-40"
          style={{ background: 'var(--teal)' }}
        >
          {loading ? 'Comparing…' : 'Compare'}
        </button>
      </div>

      <Watchlist list={watchlist.list} onSelect={addPicked} onRemove={watchlist.remove} actionLabel="Add to comparison:" />

      {tickers.length === 0 && <EmptyCard message="No comparison yet. Add two or three tickers and press Compare." />}
      {tickers.length === 1 && <EmptyCard message="Those were the same ticker. Add a different one to compare." />}

      {tickers.length >= 2 && (
        <>
          <div className="card overflow-x-auto">
            <table className="w-full min-w-[480px]">
              <thead>
                <tr>
                  <th />
                  {tickers.map((t, i) => (
                    <th key={t} className="text-left pb-2 pr-4">
                      <span className="font-mono text-base" style={{ color: COLORS[i] }}>{t}</span>
                      <span className="block text-xs font-normal text-mute">{results[t]?.data.stock?.company_name || ''}</span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <Row label="Price" tickers={tickers} render={(t) => cell(t, 'stock', (s) => `$${s.current_price.toFixed(2)}`, true)} />
                <Row label="Last day" tickers={tickers} render={(t) => cell(t, 'stock', (s) => `${sign(s.price_change_pct)}${s.price_change_pct.toFixed(2)}%`)} />
                <Row label="3-month return" hint="first to last close" tickers={tickers}
                     render={(t) => cell(t, 'stock', (s) => { const r = periodReturn(s.prices); return r == null ? dash : `${sign(r)}${r.toFixed(1)}%` })} />
                <Row label="Market cap" tickers={tickers} render={(t) => cell(t, 'stock', (s) => s.stats?.market_cap ?? dash)} />
                <Row label="P/E (trailing)" tickers={tickers} render={(t) => cell(t, 'stock', (s) => s.stats?.pe_ratio ?? dash)} />
                <Row label="News sentiment" hint="avg score, −1 to +1" tickers={tickers}
                     render={(t) => cell(t, 'sentiment', (s) => s.count === 0 ? <span className="text-xs font-sans text-mute">No recent news found</span> : `${sign(s.avg_score)}${s.avg_score.toFixed(2)}  (${s.count} headlines)`, true)} />
                <Row label="Positive / negative" tickers={tickers}
                     render={(t) => cell(t, 'sentiment', (s) => s.count === 0 ? dash : `${s.pct_positive.toFixed(0)}% / ${s.pct_negative.toFixed(0)}%`)} />
                <Row label="Model accuracy" hint="walk-forward" tickers={tickers}
                     render={(t) => cell(t, 'prediction', (p) => `${(p.evaluation.accuracy * 100).toFixed(1)}%`, true)} />
                <Row label="Baseline" hint="always predict majority" tickers={tickers}
                     render={(t) => cell(t, 'prediction', (p) => `${(p.evaluation.baseline_accuracy * 100).toFixed(1)}%`)} />
                <Row label="Test days" tickers={tickers} render={(t) => cell(t, 'prediction', (p) => p.evaluation.test_days.toLocaleString())} />
                <Row label="Model verdict" tickers={tickers}
                     render={(t) => cell(t, 'prediction', (p) => (
                       <span className="text-xs font-sans" style={{ color: p.evaluation.has_edge ? 'var(--pos)' : 'var(--accent)' }}>
                         {p.evaluation.has_edge ? 'Beat baseline beyond noise' : 'No reliable edge over the baseline'}
                       </span>
                     ))} />
              </tbody>
            </table>
          </div>

          <Chart
            title="Price, rebased to 100"
            note="Each line starts at 100 on the first day of the 3-month window, so you compare change, not price level."
            loading={tickers.some((t) => results[t]?.loading.stock)}
            data={rebasedSeries(tickers, results)} tickers={tickers} domain={['auto', 'auto']} ref0={100}
          />
          <Chart
            title="Daily news sentiment · 30 days"
            note="Average FinBERT score per day. Days without scored headlines are skipped."
            loading={tickers.some((t) => results[t]?.loading.sentiment)}
            data={sentimentSeries(tickers, results)} tickers={tickers} domain={[-1, 1]} ref0={0}
          />
        </>
      )}
    </div>
  )
}
