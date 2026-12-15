import { ago, signed } from '../../lib/format'
import { sentimentColor, toneColor } from '../../lib/sentimentColor'

const safeUrl = (u) => (/^https?:\/\//i.test(u || '') ? u : undefined)

export default function NewsFeed({ items, pending, failed, fallback, unchecked, partial }) {
  return (
    <>
      <h2 className="mh3">Biggest news today</h2>
      {items.length > 0 && (
        <ol className="news">
          {items.map((h) => (
            <li key={h.url || h.title}>
              <span className="n" style={{ color: toneColor(h.score) }}>{signed(h.score)}</span>
              <div>
                <a href={safeUrl(h.url)} target="_blank" rel="noreferrer noopener">
                  <b className="tk">{h.ticker}</b>
                  {h.title}
                </a>
                <span className="meta">{h.source}, {ago(h.published_at)}</span>
                <i className="tick" style={{ width: `${Math.round(Math.abs(h.score) * 100)}%`, background: sentimentColor(h.score) }} />
              </div>
            </li>
          ))}
        </ol>
      )}
      {items.length === 0 && !pending && !failed.length && (
        <p className="mt-4 text-mute">No headlines for your stocks in the last 24 hours.</p>
      )}
      <p role="status" className="mt-3 text-mute">{pending ? 'Reading the news…' : ''}</p>
      {partial.length > 0 && <p className="text-neg">A news source didn’t answer for {partial.join(', ')}, so those scores rest on fewer headlines than usual.</p>}
      {failed.length > 0 && <p className="text-neg">News couldn’t load for {failed.join(', ')}. Use Retry in the watchlist.</p>}
      <p className="fine">
        Headlines from the last 24 hours, from Yahoo Finance and Google News, scored by {fallback ? 'a finance word list because FinBERT could not load' : 'FinBERT'}.
        Scores run from −1 to +1. Only headlines that name the company or ticker are counted, up to 30 per stock, spread over the month.
        {unchecked.length > 0 && ` Not checked for ${unchecked.join(', ')}, because the company name couldn’t be looked up.`}
      </p>
    </>
  )
}
