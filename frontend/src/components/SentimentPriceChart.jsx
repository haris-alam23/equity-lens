import { ComposedChart, Line, Bar, Cell, XAxis, YAxis, Tooltip, ReferenceLine, ResponsiveContainer } from 'recharts'

import LoadingCard from './LoadingCard'
import { EmptyCard } from './StateCard'

const DAY = 86400000
const fmt = (n) => `${n > 0 ? '+' : ''}${n.toFixed(2)}`

// Merge price closes and daily sentiment onto one date axis covering the last 30 days.
export function mergeSeries(prices, daily) {
  if (!prices?.length) return []
  const last = new Date(prices[prices.length - 1].date).getTime()
  const cutoff = last - 30 * DAY
  const byDate = new Map()
  for (const p of prices) {
    if (new Date(p.date).getTime() >= cutoff) byDate.set(p.date, { date: p.date, close: p.close, sentiment: null, count: 0 })
  }
  for (const d of daily || []) {
    if (new Date(d.date).getTime() < cutoff) continue
    const row = byDate.get(d.date) || { date: d.date, close: null, sentiment: null, count: 0 }
    row.sentiment = d.avg_score
    row.count = d.count
    byDate.set(d.date, row)
  }
  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date))
}

export default function SentimentPriceChart({ stock, sentiment, loading, error }) {
  if (loading) return <LoadingCard title="Lining up price and sentiment…" />
  // The panels for each source carry the retry button; this one just explains the gap.
  if (error) return <EmptyCard title="Price vs. News Sentiment" message={`Can't draw this chart: ${error}`} />
  if (!stock) return <EmptyCard title="Price vs. News Sentiment" message="No price data to draw." />
  const rows = mergeSeries(stock.prices, sentiment?.daily)
  const withNews = rows.filter((r) => r.sentiment != null).length

  return (
    <div className="card animate-fade-in-up-2">
      <div className="flex items-baseline justify-between gap-2 flex-wrap mb-1">
        <h3 className="text-xs font-semibold tracking-widest uppercase" style={{ color: 'rgba(0,255,255,0.7)' }}>
          Price vs. News Sentiment · 30 days
        </h3>
        <span className="text-xs text-gray-600 font-mono">{stock.ticker}</span>
      </div>
      <p className="text-xs text-gray-500 mb-3">
        Line: closing price (left axis). Bars: average FinBERT score of that day's headlines (right axis, −1 to +1).
        Days with no scored headlines have no bar.
      </p>

      {!sentiment || sentiment.count === 0 ? (
        <p className="text-sm text-gray-400 py-8">No recent news found, so there is no sentiment series to draw against price.</p>
      ) : (
        <>
          <ResponsiveContainer width="100%" height={260}>
            <ComposedChart data={rows} margin={{ top: 8, right: 4, left: 0, bottom: 0 }}>
              <XAxis dataKey="date" tick={{ fill: '#6b7280', fontSize: 10 }} tickFormatter={(d) => d.slice(5)} axisLine={false} tickLine={false} minTickGap={24} />
              <YAxis yAxisId="p" domain={['auto', 'auto']} tick={{ fill: '#6b7280', fontSize: 10 }} axisLine={false} tickLine={false} width={48} tickFormatter={(v) => `$${v}`} />
              <YAxis yAxisId="s" orientation="right" domain={[-1, 1]} ticks={[-1, 0, 1]} tick={{ fill: '#6b7280', fontSize: 10 }} axisLine={false} tickLine={false} width={28} />
              <ReferenceLine yAxisId="s" y={0} stroke="#374151" />
              <Tooltip
                contentStyle={{ background: '#040C2E', border: '1px solid #1f2937', borderRadius: 6, fontSize: 12 }}
                formatter={(v, name, p) =>
                  name === 'Sentiment'
                    ? [`${fmt(v)} (${p.payload.count} headline${p.payload.count === 1 ? '' : 's'})`, name]
                    : [`$${v.toFixed(2)}`, name]}
              />
              <Bar yAxisId="s" dataKey="sentiment" name="Sentiment" maxBarSize={10} opacity={0.75}>
                {rows.map((r) => (
                  <Cell key={r.date} fill={r.sentiment >= 0 ? '#22c55e' : '#ef4444'} />
                ))}
              </Bar>
              <Line yAxisId="p" dataKey="close" name="Close" stroke="#00FFFF" strokeWidth={2} dot={false} connectNulls />
            </ComposedChart>
          </ResponsiveContainer>
          <p className="text-xs text-gray-600 mt-2">
            {withNews} days with news out of {rows.length} shown. The whole series rests on {sentiment.count} scored headlines, so single days are noisy.
            This chart shows co-movement, not cause and effect.
          </p>
        </>
      )}
    </div>
  )
}
