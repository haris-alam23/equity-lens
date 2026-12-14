// Momentum, sentiment and the model, side by side. Deliberately not combined into one score:
// there is no tested way to weight them.

const sign = (n) => (n > 0 ? '+' : '')
const tone = (n) => (n > 0 ? '#22c55e' : n < 0 ? '#ef4444' : '#d1d5db')

// Return over the last `days` trading days, from closing prices.
function trailingReturn(prices, days) {
  if (prices.length <= days) return null
  return (prices[prices.length - 1].close / prices[prices.length - 1 - days].close - 1) * 100
}

function Metric({ label, value, color }) {
  return (
    <div className="flex justify-between gap-3 text-sm py-1">
      <span className="text-gray-500">{label}</span>
      <span className="font-mono" style={{ color: color || '#d1d5db' }}>{value}</span>
    </div>
  )
}

const pct = (v) => (v == null ? '—' : `${sign(v)}${v.toFixed(2)}%`)

function Momentum({ stock }) {
  const { prices } = stock
  if (!prices?.length) return <p className="text-sm text-gray-500">No price history for this ticker.</p>
  const last = prices[prices.length - 1]
  const vsMa = last.ma10 ? (last.close / last.ma10 - 1) * 100 : null
  return (
    <>
      {[['5-day return', trailingReturn(prices, 5)], ['10-day return', trailingReturn(prices, 10)], ['21-day return', trailingReturn(prices, 21)], ['vs. 10-day average', vsMa]].map(([label, v]) => (
        <Metric key={label} label={label} value={pct(v)} color={v == null ? undefined : tone(v)} />
      ))}
      <Metric label="RSI (14)" value={last.rsi == null ? '—' : last.rsi.toFixed(0)} />
      <p className="text-xs text-gray-600 mt-2">Trading days, latest available price as of {last.date}.</p>
    </>
  )
}

function Sentiment({ sentiment }) {
  if (sentiment.count === 0) return <p className="text-sm text-gray-500">No recent news found.</p>
  return (
    <>
      <Metric label="Average score (−1 to +1)" value={`${sign(sentiment.avg_score)}${sentiment.avg_score.toFixed(2)}`} />
      <Metric label="Positive" value={`${sentiment.pct_positive.toFixed(0)}%`} />
      <Metric label="Neutral" value={`${sentiment.pct_neutral.toFixed(0)}%`} />
      <Metric label="Negative" value={`${sentiment.pct_negative.toFixed(0)}%`} />
      <p className="text-xs text-gray-600 mt-2">
        {sentiment.count} headlines from the last 30 days, scored by {sentiment.model === 'finbert' ? 'FinBERT' : 'the word-list fallback'}.
      </p>
    </>
  )
}

function ModelView({ prediction }) {
  const ev = prediction.evaluation
  return (
    <>
      <p className="text-sm mb-2" style={{ color: ev.has_edge ? '#22c55e' : '#f59e0b' }}>
        {ev.has_edge ? 'Beat the baseline beyond noise' : 'No reliable edge over the baseline'}
      </p>
      <Metric label="Model accuracy" value={`${(ev.accuracy * 100).toFixed(1)}%`} />
      <Metric label="Baseline" value={`${(ev.baseline_accuracy * 100).toFixed(1)}%`} />
      <Metric label="Test days" value={ev.test_days.toLocaleString()} />
      <Metric label="Today's lean" value={`${prediction.prediction}${ev.has_edge ? '' : ' (treat as noise)'}`} />
    </>
  )
}

function Column({ title, loading, loadingText, error, onRetry, data, children }) {
  return (
    <section aria-busy={loading}>
      <h4 className="text-xs font-semibold uppercase tracking-widest text-gray-400 mb-2">{title}</h4>
      {loading ? (
        <p className="text-sm text-gray-600 animate-pulse">{loadingText}</p>
      ) : error ? (
        <>
          <p role="alert" className="text-sm text-red-400">{error}</p>
          <button onClick={onRetry} className="mt-2 text-xs underline text-gray-400 hover:text-white">Try again</button>
        </>
      ) : data ? (
        children
      ) : (
        <p className="text-sm text-gray-600">Nothing to show.</p>
      )}
    </section>
  )
}

export default function SignalBreakdown({ data, loading, errors, onRetry }) {
  return (
    <div className="card animate-fade-in-up-2">
      <h3 className="text-xs font-semibold tracking-widest uppercase mb-1" style={{ color: 'rgba(0,255,255,0.7)' }}>
        Signal Breakdown
      </h3>
      <p className="text-xs text-gray-500 mb-4">
        Three separate readings. They are not blended into one score because no weighting of them has been tested.
      </p>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <Column title="Momentum" data={data.stock} loading={loading.stock} loadingText="Loading prices…" error={errors.stock} onRetry={() => onRetry('stock')}>
          {data.stock && <Momentum stock={data.stock} />}
        </Column>
        <Column title="News sentiment" data={data.sentiment} loading={loading.sentiment} loadingText="Reading headlines…" error={errors.sentiment} onRetry={() => onRetry('sentiment')}>
          {data.sentiment && <Sentiment sentiment={data.sentiment} />}
        </Column>
        <Column title="Model verdict" data={data.prediction} loading={loading.prediction} loadingText="Testing the model. The first run for a ticker takes a few seconds…" error={errors.prediction} onRetry={() => onRetry('prediction')}>
          {data.prediction && <ModelView prediction={data.prediction} />}
        </Column>
      </div>
    </div>
  )
}
