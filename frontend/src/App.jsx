import { useState, useEffect, useRef } from 'react'
import Header from './components/Header'
import ErrorBoundary from './components/ErrorBoundary'
import CompareView from './components/CompareView'
import WakingNotice from './components/WakingNotice'
import { fetchModelSummary } from './api/client'
import Landing from './pages/Landing'
import Home from './pages/Home'
import Research from './pages/Research'
import { useHashRoute } from './hooks/useHashRoute'
import { useStockData } from './hooks/useStockData'
import { useWatchlist } from './hooks/useWatchlist'
import { loadRecent, saveRecent, withRecent } from './lib/recent'

export default function App() {
  const [page, go] = useHashRoute()
  // Held here so the looked-up stock survives moving between pages.
  const stockData = useStockData()
  const watchlist = useWatchlist()

  // Start waking a sleeping server as soon as any page opens. This reads a saved file; nothing is scored.
  useEffect(() => { fetchModelSummary().catch(() => {}) }, [])

  // What's typed in the header search filters the watchlist while on Home.
  const [filter, setFilter] = useState('')
  useEffect(() => setFilter(''), [page])

  // "Compare with…" on Research opens Compare with that stock already picked.
  const [compareSeed, setCompareSeed] = useState(null)
  useEffect(() => { if (page !== 'compare') setCompareSeed(null) }, [page])
  const compareWith = (ticker) => { setCompareSeed(ticker); go('compare') }

  // Page changes don't reload, so set the title and move focus to the new content ourselves.
  const main = useRef(null)
  const lastPage = useRef(page)
  useEffect(() => {
    const name = { home: 'Home', research: stockData.activeTicker || 'Research', compare: 'Compare' }[page]
    document.title = name ? `${name} · EquityLens` : 'EquityLens'
  }, [page, stockData.activeTicker])
  useEffect(() => {
    if (lastPage.current === page) return
    lastPage.current = page
    main.current?.focus({ preventScroll: true })
  }, [page])

  const openTicker = (ticker) => {
    saveRecent(withRecent(loadRecent(), ticker))
    stockData.search(ticker)
    go('research')
  }

  return (
    <div className="min-h-screen">
      {/* the hash is used for routing, so this moves focus by hand */}
      <a className="skip" href="#main" onClick={(e) => { e.preventDefault(); main.current.focus() }}>Skip to content</a>
      <Header page={page} onSearch={openTicker} onType={setFilter} />

      <main id="main" ref={main} tabIndex={-1} className="wrap pb-14">
        <WakingNotice />
        {/* keyed by page so an error on one page doesn't stick to the next */}
        <ErrorBoundary key={page}>
          {page === 'landing' && <Landing />}
          {page === 'home' && <Home watchlist={watchlist} onOpen={openTicker} filter={filter} />}
          {page === 'research' && <Research stockData={stockData} watchlist={watchlist} onOpen={openTicker} onCompare={compareWith} />}
          {page === 'compare' && (
            <>
              <h1 className="title">Compare</h1>
              <CompareView watchlist={watchlist} initial={compareSeed} />
            </>
          )}
        </ErrorBoundary>
        <p className="foot">
          For education only. Not financial advice. Prices and headlines come from public sources and may be delayed.
        </p>
      </main>
    </div>
  )
}
