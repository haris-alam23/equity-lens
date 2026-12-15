import LoadingCard from './LoadingCard'
import { ErrorCard } from './StateCard'

function scoreColor(score) {
  if (score >= 0.05) return 'var(--pos)'
  if (score <= -0.05) return 'var(--neg)'
  return 'var(--accent)'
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
            className="text-sm text-ink hover:text-ink transition-colors leading-snug"
          >
            {h.title}
          </a>
        ) : (
          <p className="text-sm text-ink leading-snug">{h.title}</p>
        )}
        <p className="text-xs text-mute mt-0.5">
          {h.source}
          {h.published_at && ` · ${timeAgo(h.published_at)}`}
        </p>
      </div>
      <div className="text-right shrink-0 font-mono text-xs">
        <p style={{ color }}>{h.sentiment} {fmt(h.score)}</p>
        {h.contribution != null && (
          <p className="text-mute" title="This headline's share of the average: score ÷ number of headlines">
            {h.contribution > 0 ? '+' : ''}{h.contribution.toFixed(3)} to avg
          </p>
        )}
        {h.probs && (
          <p className="text-mute" title="FinBERT class probabilities">
            +{Math.round(h.probs.positive * 100)} / ={Math.round(h.probs.neutral * 100)} / −{Math.round(h.probs.negative * 100)}
          </p>
        )}
      </div>
    </li>
  )
}

export default function SentimentSection({ data, loading, error, onRetry }) {
  if (loading) return <LoadingCard type="sentiment" />
  if (error) return <ErrorCard title="News Sentiment" message={error} onRetry={onRetry} />
  if (!data) return null

  if (data.count === 0) {
    return (
      <div className="card">
        <h3 className="text-xs font-semibold tracking-widest mb-3 uppercase" style={{ color: 'var(--accent)' }}>
          News Sentiment
        </h3>
        <p className="text-sm text-mute">{data.message} ({data.ticker}).</p>
        <p className="text-xs text-mute mt-1">
          Sources checked: Yahoo Finance (via yfinance) and Google News. Nothing is shown in place of real headlines.
        </p>
      </div>
    )
  }

  const { avg_score, pct_positive, pct_neutral, pct_negative, headlines, top_headlines, model, model_note, count } = data
  const color = scoreColor(avg_score)

  return (
    <div className="card">
      <div className="flex items-baseline justify-between mb-4 gap-2 flex-wrap">
        <h3 className="text-xs font-semibold tracking-widest uppercase" style={{ color: 'var(--accent)' }}>
          News Sentiment
        </h3>
        <span className="text-xs text-mute font-mono">
          {count} headlines · {model === 'finbert' ? 'FinBERT (int8 ONNX)' : 'word-list fallback'}
        </span>
      </div>

      {model_note && (
        <p className="text-xs mb-4 px-3 py-2 rounded" style={{ background: 'var(--ground)', color: 'var(--accent)' }}>
          {model_note}
        </p>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        {/* Summary + daily series */}
        <div>
          <div className="flex items-end gap-6 mb-5">
            <div>
              <p className="text-3xl font-bold font-mono leading-none" style={{ color }}>{fmt(avg_score)}</p>
              <p className="text-xs text-mute mt-1">{scoreLabel(avg_score)} · average score (−1 to +1)</p>
            </div>
            <div className="text-xs font-mono space-y-0.5">
              <p style={{ color: 'var(--pos)' }}>{pct_positive.toFixed(0)}% positive</p>
              <p style={{ color: 'var(--accent)' }}>{pct_neutral.toFixed(0)}% neutral</p>
              <p style={{ color: 'var(--neg)' }}>{pct_negative.toFixed(0)}% negative</p>
            </div>
          </div>

          <p className="text-xs text-mute leading-relaxed">
            The average is the mean of {count} headline scores. Each score is P(positive) − P(negative) from the
            model. The daily series is drawn against price in the chart above.
          </p>
          <p className="text-xs text-mute leading-relaxed mt-2">
            {data.relevance_checked
              ? `Only headlines that name the company or ticker are counted, up to 8 a day. ${data.left_out} that didn’t were left out.`
              : 'The company name couldn’t be looked up, so these headlines weren’t checked for relevance.'}
          </p>
          {data.missing_sources?.length > 0 && (
            <p className="text-xs text-neg leading-relaxed mt-2">
              {data.missing_sources.join(' and ')} didn’t answer, so this rests on fewer headlines than usual.
            </p>
          )}
        </div>

        {/* Why this score */}
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest mb-1 text-mute">
            Why this score: headlines that moved it most
          </p>
          <ul className="divide-y divide-line">
            {top_headlines.map((h) => <HeadlineRow key={h.url || h.title} h={h} />)}
          </ul>
        </div>
      </div>

      <details className="mt-6">
        <summary className="text-xs text-mute cursor-pointer hover:text-ink">
          All {count} scored headlines
        </summary>
        <ul className="divide-y divide-line mt-2">
          {headlines.map((h) => <HeadlineRow key={h.url || h.title} h={h} />)}
        </ul>
      </details>
    </div>
  )
}
