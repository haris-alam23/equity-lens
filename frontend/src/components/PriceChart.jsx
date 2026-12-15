import { useState, useEffect } from 'react'
import {
  LineChart,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
  ReferenceLine,
  Cell,
} from 'recharts'
import LoadingCard from './LoadingCard'
import { ErrorCard, EmptyCard } from './StateCard'
import { fetchStock, errorMessage } from '../api/client'

// Map display label → API period value
const TIMEFRAMES = [
  { label: '1W', value: '7d' },
  { label: '1M', value: '1mo' },
  { label: '3M', value: '3mo' },
  { label: '6M', value: '6mo' },
  { label: '1Y', value: '1y' },
]

function formatDate(dateStr) {
  const d = new Date(dateStr)
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

function formatVolume(v) {
  if (v == null) return '—'
  if (v >= 1e9) return `${(v / 1e9).toFixed(1)}B`
  if (v >= 1e6) return `${(v / 1e6).toFixed(1)}M`
  if (v >= 1e3) return `${(v / 1e3).toFixed(0)}K`
  return `${v}`
}

function PriceTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null
  return (
    <div className="bg-card border border-border rounded-xl p-3 text-xs shadow-xl">
      <p className="text-mute mb-2 font-medium">{formatDate(label)}</p>
      {payload.map((entry) => (
        <div key={entry.dataKey} className="flex items-center justify-between gap-4">
          <span style={{ color: entry.color }}>{entry.name}</span>
          <span className="font-mono font-semibold">${entry.value?.toFixed(2)}</span>
        </div>
      ))}
    </div>
  )
}

function VolumeTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null
  return (
    <div className="bg-card border border-border rounded-xl p-3 text-xs shadow-xl">
      <p className="text-mute mb-1 font-medium">{formatDate(label)}</p>
      <div className="flex items-center justify-between gap-4">
        <span style={{ color: '#E4EEEA' }}>Volume</span>
        <span className="font-mono font-semibold">{formatVolume(payload[0]?.value)}</span>
      </div>
    </div>
  )
}

function RsiTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null
  const val = payload[0]?.value
  return (
    <div className="bg-card border border-border rounded-xl p-3 text-xs shadow-xl">
      <p className="text-mute mb-1 font-medium">{formatDate(label)}</p>
      <div className="flex items-center justify-between gap-4">
        <span style={{ color: 'var(--accent)' }}>RSI</span>
        <span className="font-mono font-semibold">{val != null ? val.toFixed(1) : '—'}</span>
      </div>
    </div>
  )
}


export default function PriceChart({ data: initialData, loading: externalLoading, error: externalError, onRetry }) {
  const [period, setPeriod] = useState('3mo')
  const [chartData, setChartData] = useState(null)
  const [innerLoading, setInnerLoading] = useState(false)
  const [innerError, setInnerError] = useState(null)

  // Mirror the parent's data into local state (local state exists only so the period
  // buttons can swap in a different range). A new search resets `initialData` to null,
  // so clear local state too, otherwise a failed search keeps showing the previous ticker.
  useEffect(() => {
    setChartData(initialData || null)
    setInnerError(null)
    setPeriod('3mo')
  }, [initialData])

  const handlePeriodChange = async (newPeriod) => {
    if (!chartData || newPeriod === period) return
    setPeriod(newPeriod)
    setInnerLoading(true)
    setInnerError(null)
    try {
      const res = await fetchStock(chartData.ticker, newPeriod)
      setChartData(res.data)
    } catch (err) {
      setInnerError(errorMessage(err))
    } finally {
      setInnerLoading(false)
    }
  }

  const loading = externalLoading || innerLoading
  const error = innerError || externalError

  if (externalLoading) return <LoadingCard title="Fetching price data..." />
  if (externalError && !chartData) return <ErrorCard title="Price" message={externalError} onRetry={onRetry} />
  if (!chartData) return null

  const { ticker, company_name, current_price, price_change_pct, prices } = chartData
  if (!prices?.length) return <EmptyCard title="Price" message={`No price history for ${ticker}.`} />
  const isPositive = price_change_pct >= 0

  // Sample to ~90 data points for cleaner chart
  const step = Math.max(1, Math.floor(prices.length / 90))
  const sampled = prices.filter((_, i) => i % step === 0 || i === prices.length - 1)

  return (
    <div className="card">
      {/* Header row: ticker info + timeframe pills */}
      <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
        <div>
          <h2 className="text-xl font-bold">{ticker}</h2>
          <p className="text-sm text-mute">{company_name}</p>
        </div>
        <div className="flex flex-col items-end gap-2">
          <div className="text-right">
            <p className="text-2xl font-bold font-mono">${current_price.toFixed(2)}</p>
            <p className={`text-sm font-semibold ${isPositive ? 'text-pos' : 'text-neg'}`}>
              {isPositive ? '+' : ''}{price_change_pct.toFixed(2)}% last trading day
            </p>
          </div>
          {/* Timeframe selector pills */}
          <div className="flex flex-wrap justify-end gap-1">
            {TIMEFRAMES.map(({ label, value }) => (
              <button
                key={value}
                onClick={() => handlePeriodChange(value)}
                disabled={loading}
                className="min-w-[44px] min-h-[44px] px-2.5 rounded-full text-xs font-semibold transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                style={
                  period === value
                    ? { background: 'var(--ink)', color: 'var(--deep)' }
                    : { background: 'var(--ground)', color: 'var(--mute)' }
                }
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Loading overlay indicator */}
      {innerLoading && (
        <p role="status" className="text-xs text-mute mb-2">Updating chart…</p>
      )}
      {innerError && (
        <p className="text-xs text-neg mb-2">{innerError}</p>
      )}

      {/* Main price chart */}
      <ResponsiveContainer width="100%" height={280}>
        <LineChart data={sampled} margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" vertical={false} />
          <XAxis
            dataKey="date"
            tickFormatter={formatDate}
            tick={{ fill: 'var(--mute)', fontSize: 11 }}
            tickLine={false}
            axisLine={false}
            interval="preserveStartEnd"
          />
          <YAxis
            domain={['auto', 'auto']}
            tick={{ fill: 'var(--mute)', fontSize: 11 }}
            tickLine={false}
            axisLine={false}
            tickFormatter={(v) => `$${v.toFixed(0)}`}
            width={52}
          />
          <Tooltip content={<PriceTooltip />} />
          <Legend
            wrapperStyle={{ fontSize: '12px', paddingTop: '16px' }}
            formatter={(value) => <span style={{ color: 'var(--mute)' }}>{value}</span>}
          />
          <Line
            type="monotone"
            dataKey="close"
            name="Close"
            stroke="#E4EEEA"
            strokeWidth={2}
            dot={false}
            activeDot={{ r: 4, fill: '#E4EEEA' }}
          />
          <Line
            type="monotone"
            dataKey="ma5"
            name="MA 5"
            stroke="var(--pos)"
            strokeWidth={1.5}
            dot={false}
            strokeDasharray="4 2"
          />
          <Line
            type="monotone"
            dataKey="ma10"
            name="MA 10"
            stroke="var(--accent)"
            strokeWidth={1.5}
            dot={false}
            strokeDasharray="4 2"
          />
        </LineChart>
      </ResponsiveContainer>

      {/* Volume sub-chart */}
      <div className="mt-2">
        <p className="text-xs text-mute mb-1 ml-1">Volume</p>
        <ResponsiveContainer width="100%" height={60}>
          <BarChart data={sampled} margin={{ top: 0, right: 4, bottom: 0, left: 0 }}>
            <XAxis dataKey="date" hide />
            <YAxis hide domain={['auto', 'auto']} />
            <Tooltip content={<VolumeTooltip />} cursor={{ fill: 'rgba(228,238,234,0.06)' }} />
            <Bar dataKey="volume" name="Volume" isAnimationActive={false}>
              {sampled.map((_, idx) => (
                <Cell key={idx} fill="var(--teal)" />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>

      {/* RSI sub-chart */}
      <div className="mt-2">
        <p className="text-xs text-mute mb-1 ml-1">RSI (14)</p>
        <ResponsiveContainer width="100%" height={80}>
          <LineChart data={sampled} margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
            <XAxis dataKey="date" hide />
            <YAxis
              domain={[0, 100]}
              tick={{ fill: 'var(--mute)', fontSize: 10 }}
              tickLine={false}
              axisLine={false}
              width={28}
              ticks={[30, 70]}
            />
            <Tooltip content={<RsiTooltip />} />
            {/* Overbought line */}
            <ReferenceLine y={70} stroke="var(--neg)" strokeDasharray="4 2" strokeWidth={1} />
            {/* Oversold line */}
            <ReferenceLine y={30} stroke="var(--pos)" strokeDasharray="4 2" strokeWidth={1} />
            <Line
              type="monotone"
              dataKey="rsi"
              name="RSI"
              stroke="var(--accent)"
              strokeWidth={1.5}
              dot={false}
              connectNulls
            />
          </LineChart>
        </ResponsiveContainer>
        <div className="flex gap-4 mt-1 ml-1">
          <span className="text-xs text-neg">— 70 overbought</span>
          <span className="text-xs text-pos">— 30 oversold</span>
        </div>
      </div>
    </div>
  )
}
