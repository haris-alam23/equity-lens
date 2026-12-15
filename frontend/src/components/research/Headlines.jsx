import { useState } from 'react'
import { signed } from '../../lib/format'
import { sentimentColor, toneColor } from '../../lib/sentimentColor'

const FILTERS = [['all', 'All'], ['positive', 'Good news'], ['negative', 'Bad news']]
const FIRST = 10

const safeUrl = (u) => (/^https?:\/\//i.test(u || '') ? u : undefined)
const age = (ts) => {
  const days = Math.floor((Date.now() - Date.parse(ts)) / 86400000)
  return Number.isNaN(days) ? '' : days < 1 ? 'today' : days === 1 ? '1 day ago' : `${days} days ago`
}

// Every scored headline, the ones that moved the average most first.
export default function Headlines({ news }) {
  const [filter, setFilter] = useState('all')
  const [all, setAll] = useState(false)
  const matching = news.headlines
    .filter((h) => filter === 'all' || h.sentiment === filter)
    .sort((a, b) => Math.abs(b.score) - Math.abs(a.score))
  const shown = all ? matching : matching.slice(0, FIRST)

  return (
    <>
      <p className="mt-2 text-mute">
        Average score <b className="text-ink">{signed(news.avg_score)}</b> across {news.count} headlines. Strongest first.
      </p>
      <div className="flex flex-wrap gap-2 mt-3" role="group" aria-label="Filter headlines">
        {FILTERS.map(([id, label]) => (
          <button key={id} type="button" className="chip" aria-pressed={filter === id} onClick={() => setFilter(id)}>{label}</button>
        ))}
      </div>
      <ol className="news">
        {shown.map((h) => (
          <li key={h.url || h.title}>
            <span className="n" style={{ color: toneColor(h.score) }}>{signed(h.score)}</span>
            <div>
              <a href={safeUrl(h.url)} target="_blank" rel="noreferrer noopener">{h.title}</a>
              <span className="meta">
                {[h.source, age(h.published_at)].filter(Boolean).join(', ')}
                {h.contribution != null && ` · moved the average ${signed(h.contribution, 3)}`}
              </span>
              <i className="tick" style={{ width: `${Math.round(Math.abs(h.score) * 100)}%`, background: sentimentColor(h.score) }} />
            </div>
          </li>
        ))}
      </ol>
      {matching.length === 0 && <p className="mt-4 text-mute">No {filter === 'positive' ? 'good' : 'bad'} news among these headlines.</p>}
      {matching.length > FIRST && (
        <button type="button" className="chip mt-5" aria-expanded={all} onClick={() => setAll((v) => !v)}>
          {all ? 'Show fewer' : `Show all ${matching.length}`}
        </button>
      )}
      <p className="fine">
        Headlines from Yahoo Finance and Google News, scored by {news.model === 'finbert' ? 'FinBERT' : 'a finance word list'}.
        Scores run from −1 to +1.{' '}
        {news.relevance_checked
          ? `Only headlines that name the company or ticker are counted, up to 30 per stock. ${news.left_out} that didn’t were left out.`
          : 'The company name couldn’t be looked up, so these headlines weren’t checked for relevance.'}
      </p>
      {news.model_note && <p className="mt-2 text-neg text-sm">{news.model_note}</p>}
      {news.missing_sources?.length > 0 && (
        <p className="mt-2 text-neg text-sm">{news.missing_sources.join(' and ')} didn’t answer, so this rests on fewer headlines than usual.</p>
      )}
    </>
  )
}
