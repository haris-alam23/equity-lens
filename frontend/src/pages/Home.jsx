import { useState } from 'react'
import { useDashboard } from '../hooks/useDashboard'
import { lastDays } from '../lib/format'
import { DAYS, alignPrices, storyOfTheDay, recentHeadlines } from '../lib/dashboard'
import OverviewChart from '../components/home/OverviewChart'
import NewsFeed from '../components/home/NewsFeed'
import WatchPanel from '../components/home/WatchPanel'
import ModelCheck from '../components/home/ModelCheck'

export default function Home({ watchlist, onOpen, filter = '' }) {
  const { entry, retry, scoring, scoreNews } = useDashboard(watchlist.list)
  const [pointed, setPointed] = useState(null)
  const [day, setDay] = useState(null)
  const days = lastDays(DAYS)

  const rows = watchlist.list.map((ticker) => {
    const e = entry(ticker)
    const price = e.price || { loading: true }
    const news = e.news || (scoring ? { loading: true } : { idle: true })
    return { ticker, price, news, name: price.data?.company_name || ticker }
  })
  const q = filter.trim().toLowerCase()
  const shown = rows.filter((r) => !q || r.ticker.toLowerCase().includes(q) || r.name.toLowerCase().includes(q))

  const series = rows.flatMap((r) => {
    const aligned = r.price.data && alignPrices(r.price.data.prices, days)
    return aligned ? [{ ticker: r.ticker, ...aligned }] : []
  })
  const pending = rows.filter((r) => !r.news.data && !r.news.error).length
  const story = storyOfTheDay(rows.map((r) => ({ ...r, news: r.news.data })))
  const active = rows.some((r) => r.ticker === pointed) ? pointed : story.ticker || watchlist.list[0]
  const priceWait = rows.some((r) => !r.price.data && !r.price.error)

  return (
    <>
      <div className="dash">
        <section className="main" aria-labelledby="overview-title">
          <h1 className="title" id="overview-title">Your stocks, last 30 days</h1>
          <p className="ovl">
            {rows.length === 0 ? 'Add a stock to your watchlist to start.'
              : !scoring ? 'News isn’t scored yet. Prices are ready first.'
              : pending ? `Reading the news for your stocks… ${rows.length - pending} of ${rows.length} done.`
              : rows.every((r) => r.news.error) ? 'News couldn’t load, so there is no story for today.'
              : <>{story.who && <b>{story.who}</b>}{story.text}{rows.some((r) => r.news.error) ? ' Some news couldn’t load.' : ''}</>}
          </p>
          {!scoring && rows.length > 0 && (
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
              <button type="button" className="btn-solid" onClick={scoreNews}>Score the news</button>
              <span className="text-mute">Takes a minute or two on this free server.</span>
            </div>
          )}
          {series.length > 0 ? (
            <OverviewChart days={days} series={series} active={active} day={day} onDay={setDay} />
          ) : (
            rows.length > 0 && (
              <div className="chart"><p className="py-16 text-center text-mute">{priceWait ? 'Loading prices…' : 'Prices are unavailable right now.'}</p></div>
            )
          )}
          {scoring && rows.length > 0 && (
            <NewsFeed
              items={recentHeadlines(rows.map((r) => ({ ticker: r.ticker, news: r.news.data })))}
              pending={pending > 0}
              failed={rows.filter((r) => r.news.error).map((r) => r.ticker)}
              fallback={rows.some((r) => r.news.data?.model === 'lexicon')}
              partial={rows.filter((r) => r.news.data?.missing_sources?.length).map((r) => r.ticker)}
              unchecked={rows.filter((r) => r.news.data?.relevance_checked === false).map((r) => r.ticker)}
            />
          )}
        </section>
        <WatchPanel rows={rows} shown={shown} days={days} day={day} active={active} onPoint={setPointed} onOpen={onOpen} watchlist={watchlist} retry={retry} />
      </div>
      <ModelCheck />
    </>
  )
}
