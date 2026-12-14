import LoadingCard from './LoadingCard'

function scoreColor(score) {
  if (score >= 0.05) return '#22c55e'
  if (score <= -0.05) return '#ef4444'
  return '#f59e0b'
}

function scoreLabel(score) {
  if (score >= 0.05) return 'Positive'
  if (score <= -0.05) return 'Negative'
  return 'Neutral'
}

const fmt = (n) => `${n > 0 ? '+' : ''}${n.toFixed(2)}`

function timeAgo(iso) {
  if (!iso) return ''
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86400000)
  if (days < 1) return 'today'
  return days === 1 ? '1 day ago' : `${days} days ago`
}

function HeadlineRow({ h }) {
  const color = scoreColor(h.score)
  return (
    <li className="flex gap-3 py-2">
      <span className="mt-1.5 w-1.5 h-1.5 rounded-full shrink-0" style={{ background: color }} />
      <div className="min-w-0 flex-1">
        {h.url ? (
          <a
            href={h.url}
            target="_blank"
            rel="noopener noreferrer"
            className="text-sm text-gray-300 hover:text-white transition-colors leading-snug"
          >
            {h.title}
          </a>
        ) : (
          <p className="text-sm text-gray-300 leading-snug">{h.title}</p>
        )}
        <p className="text-xs text-gray-600 mt-0.5">
          {h.source}
          {h.published_at && ` · ${timeAgo(h.published_at)}`}
        </p>
      </div>
      <div className="text-right shrink-0 font-mono text-xs">
        <p style={{ color }}>{h.sentiment} {fmt(h.score)}</p>
        {h.contribution != null && (
          <p className="text-gray-500" title="This headline's share of the average: score ÷ number of headlines">
            {h.contribution > 0 ? '+' : ''}{h.contribution.toFixed(3)} to avg
          </p>
        )}
        {h.probs && (
          <p className="text-gray-600" title="FinBERT class probabilities">
            +{Math.round(h.probs.positive * 100)} / ={Math.round(h.probs.neutral * 100)} / −{Math.round(h.probs.negative * 100)}
          </p>
        )}
      </div>
    </li>
  )
}

export default function SentimentSection({ data, loading, error }) {
  if (loading) return <LoadingCard type="sentiment" />
  if (error) return <ErrorCard message={error} />
  if (!data) return null

  if (data.count === 0) {
    return (
      <div className="card">
        <h3 className="text-xs font-semibold tracking-widest mb-3 uppercase" style={{ color: 'rgba(0,255,255,0.7)' }}>
          News Sentiment
        </h3>
        <p className="text-sm text-gray-400">No recent news found for {data.ticker}.</p>
        <p className="text-xs text-gray-600 mt-1">
          Sources checked: Yahoo Finance (via yfinance) and Google News. Nothing is shown in place of real headlines.
        </p>
      </div>
    )
  }

  const { avg_score, pct_positive, pct_neutral, pct_negative, headlines, top_headlines, model, model_note, count } = data
  const color = scoreColor(avg_score)

  return (
    <div className="card animate-fade-in-up-3">
      <div className="flex items-baseline justify-between mb-4 gap-2 flex-wrap">
        <h3 className="text-xs font-semibold tracking-widest uppercase" style={{ color: 'rgba(0,255,255,0.7)' }}>
          News Sentiment
        </h3>
        <span className="text-xs text-gray-600 font-mono">
          {count} headlines · {model === 'finbert' ? 'FinBERT (int8 ONNX)' : 'word-list fallback'}
        </span>
      </div>

      {model_note && (
        <p className="text-xs mb-4 px-3 py-2 rounded" style={{ background: 'rgba(245,158,11,0.1)', color: '#f59e0b' }}>
          {model_note}
        </p>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        {/* Summary + daily series */}
        <div>
          <div className="flex items-end gap-6 mb-5">
            <div>
              <p className="text-3xl font-bold font-mono leading-none" style={{ color }}>{fmt(avg_score)}</p>
              <p className="text-xs text-gray-500 mt-1">{scoreLabel(avg_score)} · average score (−1 to +1)</p>
            </div>
            <div className="text-xs font-mono space-y-0.5">
              <p style={{ color: '#22c55e' }}>{pct_positive.toFixed(0)}% positive</p>
              <p style={{ color: '#f59e0b' }}>{pct_neutral.toFixed(0)}% neutral</p>
              <p style={{ color: '#ef4444' }}>{pct_negative.toFixed(0)}% negative</p>
            </div>
          </div>

          <p className="text-xs text-gray-500 leading-relaxed">
            The average is the mean of {count} headline scores. Each score is P(positive) − P(negative) from the
            model. The daily series is drawn against price in the chart above.
          </p>
        </div>

        {/* Why this score */}
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest mb-1 text-gray-500">
            Why this score: headlines that moved it most
          </p>
          <ul className="divide-y divide-white/5">
            {top_headlines.map((h) => <HeadlineRow key={h.url || h.title} h={h} />)}
          </ul>
        </div>
      </div>

      <details className="mt-6">
        <summary className="text-xs text-gray-500 cursor-pointer hover:text-gray-300">
          All {count} scored headlines
        </summary>
        <ul className="divide-y divide-white/5 mt-2">
          {headlines.map((h) => <HeadlineRow key={h.url || h.title} h={h} />)}
        </ul>
      </details>
    </div>
  )
}

function ErrorCard({ message }) {
  return (
    <div className="card" style={{ borderColor: 'rgba(239, 68, 68, 0.2)', background: 'rgba(239, 68, 68, 0.05)' }}>
      <p className="text-sm text-red-400">{message}</p>
    </div>
  )
}
