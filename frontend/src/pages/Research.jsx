import { useEffect, useState } from 'react'
import SearchBar from '../components/SearchBar'
import PriceChart from '../components/PriceChart'
import SignalBreakdown from '../components/SignalBreakdown'
import PredictionCard from '../components/PredictionCard'
import { ErrorCard, EmptyCard } from '../components/StateCard'
import StockChart from '../components/research/StockChart'
import Headlines from '../components/research/Headlines'
import KeyNumbers from '../components/research/KeyNumbers'
import AlertForm from '../components/research/AlertForm'
import { DAYS, alignPrices } from '../lib/dashboard'
import { lastDays, signed } from '../lib/format'
import { loadRecent } from '../lib/recent'

// Three plain sentences, each worked out from what was loaded.
function quickTake({ data, loading, errors }, aligned, newsIdle) {
  const lines = []
  const news = data.sentiment
  if (newsIdle) lines.push({ text: 'The news isn’t scored yet.' })
  else if (loading.sentiment) lines.push({ text: 'Reading this month’s news…' })
  else if (errors.sentiment) lines.push({ tone: 'var(--neg)', text: 'The news couldn’t load, so there is no read on it.' })
  else if (news && news.count === 0) lines.push({ text: `${news.message}.` })
  else if (news) {
    const count = (label) => news.headlines.filter((h) => h.sentiment === label).length
    const good = count('positive')
    const bad = count('negative')
    const lean = (good - bad) / news.count
    const mood = lean > 0.1 ? 'mostly good' : lean < -0.1 ? 'mostly bad' : good + bad < news.count / 2 ? 'mostly neutral' : 'mixed'
    const tone = lean > 0.1 ? 'var(--pos)' : lean < -0.1 ? 'var(--neg)' : 'var(--accent)'
    lines.push({ tone, lead: 'News this month is ', strong: mood, text: `: ${good} good, ${bad} bad and ${news.count - good - bad} neutral headlines.` })
  }

  if (aligned) {
    const change = aligned.pct[aligned.pct.length - 1]
    lines.push({
      tone: change >= 0 ? 'var(--pos)' : 'var(--neg)',
      lead: 'The price is ', strong: `${change >= 0 ? 'up' : 'down'} ${Math.abs(change).toFixed(1)}%`, text: ' over 30 days.',
    })
  }

  const ev = data.prediction?.evaluation
  if (loading.prediction) lines.push({ text: 'Testing the forecast model on this stock…' })
  else if (errors.prediction) lines.push({ tone: 'var(--neg)', text: 'The forecast model couldn’t run for this stock.' })
  else if (ev) {
    const pc = (v) => `${(v * 100).toFixed(1)}%`
    lines.push({
      lead: 'The forecast model ',
      strong: ev.has_edge ? 'has beaten guessing' : 'does no better than guessing',
      text: ` for this stock: right ${pc(ev.accuracy)} of the time, against ${pc(ev.baseline_accuracy)} for guessing the usual direction.`,
    })
  }
  return lines
}

function More({ title, children }) {
  const [open, setOpen] = useState(false)
  return (
    <details className="more" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>{title}</summary>
      {/* rendered only when open: the charts need a visible width to measure */}
      {open && <div className="mt-3">{children}</div>}
    </details>
  )
}

function StockView({ stockData, watchlist, onCompare }) {
  const { data, loading, errors, activeTicker: ticker, retry } = stockData
  const [alerting, setAlerting] = useState(false)
  const [notice, setNotice] = useState('')
  const stock = data.stock
  const news = data.sentiment
  const days = lastDays(DAYS)
  const aligned = stock && alignPrices(stock.prices, days)
  const watching = watchlist.has(ticker)
  const unknown = errors.stock?.startsWith('No price data found')
  const newsIdle = !news && !loading.sentiment && !errors.sentiment
  const up = stock?.price_change_pct >= 0

  return (
    <>
      <div className="rhd">
        <div className="hd">
          <div>
            {stock && <p className="co">{stock.company_name}</p>}
            <h1>{ticker}</h1>
          </div>
          {stock && (
            <div className="px">
              <b>${stock.current_price.toFixed(2)}</b>
              <span className={`mv ${up ? 'up' : 'dn'}`}>{up ? '▲' : '▼'} {Math.abs(stock.price_change_pct).toFixed(2)}% last trading day</span>
            </div>
          )}
        </div>
        {stock && (
          <div className="flex flex-wrap gap-2.5">
            <button type="button" className={watching ? 'btn' : 'btn-solid'} aria-pressed={watching}
              disabled={!watching && watchlist.full} onClick={() => watchlist.toggle(ticker)}>
              {watching ? 'On your watchlist ✓' : watchlist.full ? 'Watchlist is full (20)' : 'Add to watchlist'}
            </button>
            <button type="button" className="btn" aria-expanded={alerting} onClick={() => { setNotice(''); setAlerting((v) => !v) }}>Set an alert</button>
            <button type="button" className="btn" onClick={() => onCompare(ticker)}>Compare with…</button>
          </div>
        )}
      </div>
      {alerting && <AlertForm ticker={ticker} watchlist={watchlist} onDone={(msg) => { setAlerting(false); setNotice(msg) }} />}
      <p role="status" className="mt-2 text-accent">{notice}</p>

      {errors.stock && <ErrorCard title="Price" message={errors.stock} onRetry={() => retry('stock')} />}
      {loading.stock && <div className="shimmer mt-6 h-80 rounded-3xl" role="status" aria-label={`Loading ${ticker}`} />}

      {!unknown && !loading.stock && (
        <div className="dash">
          <section className="main" aria-label={`${ticker} research`}>
            <ul className="qt">
              {quickTake(stockData, aligned, newsIdle).map((l) => (
                <li key={(l.lead || '') + l.text}>
                  <i style={{ background: l.tone || 'var(--accent)' }} aria-hidden="true" />
                  <span>{l.lead}{l.strong && <b style={{ color: l.tone }}>{l.strong}</b>}{l.text}</span>
                </li>
              ))}
            </ul>

            {aligned && <StockChart name={stock.company_name} days={days} aligned={aligned} news={news} newsError={errors.sentiment} newsIdle={newsIdle} />}

            <h2 className="mh3">What the news says</h2>
            {newsIdle && (
              <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
                <button type="button" className="btn-solid" onClick={() => retry('sentiment')}>Score the news for {ticker}</button>
                <span className="text-mute">Can take up to a minute on this free server.</span>
              </div>
            )}
            {loading.sentiment && <p role="status" className="mt-3 text-mute">Reading the headlines…</p>}
            {errors.sentiment && <div className="mt-3"><ErrorCard title="News" message={errors.sentiment} onRetry={() => retry('sentiment')} /></div>}
            {news && news.count === 0 && (
              <p className="mt-3 text-mute">{news.message}. Nothing is shown in place of real headlines.</p>
            )}
            {news && news.count > 0 && <Headlines news={news} />}

            <h2 className="mh3">More detail</h2>
            <More title="How the forecast model was tested on this stock">
              <PredictionCard data={data.prediction} loading={loading.prediction} error={errors.prediction} onRetry={() => retry('prediction')} />
            </More>
            <More title="Momentum, news and model side by side">
              <SignalBreakdown data={data} loading={loading} errors={errors} onRetry={retry} />
            </More>
            <More title="Longer price history, volume and indicators">
              <PriceChart data={stock} loading={loading.stock} error={errors.stock} onRetry={() => retry('stock')} />
            </More>
          </section>
          {stock && <KeyNumbers stock={stock} />}
        </div>
      )}
    </>
  )
}

export default function Research({ stockData, watchlist, onOpen, onCompare }) {
  const { activeTicker, search } = stockData

  // Never an empty page: open the last stock viewed, or the first one watched.
  useEffect(() => {
    const first = loadRecent()[0] || watchlist.list[0]
    if (!activeTicker && first) search(first, { score: false })
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <>
      {!activeTicker && <h1 className="sr-only">Research</h1>}
      <SearchBar onSearch={onOpen} current={activeTicker} />
      {activeTicker ? (
        <StockView key={activeTicker} stockData={stockData} watchlist={watchlist} onCompare={onCompare} />
      ) : (
        <div className="mt-8"><EmptyCard message="Look up a ticker to see its price, news and model test." /></div>
      )}
    </>
  )
}
