import Header from './components/Header'
import SearchBar from './components/SearchBar'
import PriceChart from './components/PriceChart'
import SentimentSection from './components/SentimentSection'
import SignalBreakdown from './components/SignalBreakdown'
import ErrorBoundary from './components/ErrorBoundary'
import PredictionCard from './components/PredictionCard'
import SentimentPriceChart from './components/SentimentPriceChart'
import Watchlist from './components/Watchlist'
import CompareView from './components/CompareView'
import { useStockData } from './hooks/useStockData'
import { useWatchlist } from './hooks/useWatchlist'

// StatsCard is added by another agent. Import it here once it exists.
// Wrap in a try/catch at module level via a lazy component pattern.
import { lazy, Suspense, useState } from 'react'

const StatsCardLazy = lazy(() =>
  import('./components/StatsCard').catch(() => ({ default: () => null }))
)

function HeroEmpty() {
  return (
    <div className="text-center py-24 animate-fade-in-up-1">
      {/* Decorative glow circle */}
      <div className="relative flex justify-center mb-8">
        <div
          className="absolute inset-0 mx-auto w-32 h-32 rounded-full blur-3xl opacity-20"
          style={{ background: 'radial-gradient(circle, #0000FF, #00FFFF)' }}
        />
        <div
          className="relative w-16 h-16 rounded-2xl flex items-center justify-center"
          style={{
            background: 'linear-gradient(135deg, rgba(0,255,255,0.15) 0%, rgba(0,0,255,0.15) 100%)',
            border: '1px solid rgba(0, 255, 255, 0.2)',
            boxShadow: '0 0 24px rgba(0,255,255,0.15)',
          }}
        >
          <svg width="28" height="28" viewBox="0 0 48 48" fill="none">
            <path
              d="M10 34L18 22L24 28L32 16L38 22"
              stroke="rgba(0,255,255,0.6)"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <circle cx="38" cy="22" r="3" fill="#6366f1" />
          </svg>
        </div>
      </div>

      <p className="text-base font-semibold text-gray-400 mb-2">Enter a ticker to get started</p>
      <p className="text-sm text-gray-600 max-w-xs mx-auto leading-relaxed">
        Price history · News sentiment · Signal breakdown · ML prediction
      </p>

      {/* Feature pills */}
      <div className="flex flex-wrap justify-center gap-2 mt-8">
        {['Price Chart', 'ML Prediction', 'Sentiment Analysis', 'Signal Breakdown'].map((f) => (
          <span
            key={f}
            className="text-xs px-3 py-1 rounded-full font-medium"
            style={{
              background: 'rgba(0, 255, 255, 0.06)',
              border: '1px solid rgba(0, 255, 255, 0.15)',
              color: 'rgba(0, 255, 255, 0.7)',
            }}
          >
            {f}
          </span>
        ))}
      </div>
    </div>
  )
}

export default function App() {
  const { data, loading, errors, activeTicker, isAnyLoading, hasResults, search, retry } = useStockData()
  const watchlist = useWatchlist()
  const [view, setView] = useState('research')
  const openTicker = (t) => { setView('research'); search(t) }

  return (
    <div className="min-h-screen">
      <Header />

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-10">
        {/* Hero search section */}
        <div className="mb-12 text-center">
          {/* Logo + product name */}
          <div className="flex items-center justify-center gap-3 mb-5">
            <div
              className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
              style={{
                background: 'linear-gradient(135deg, #0000FF 0%, #00FFFF 100%)',
                boxShadow: '0 0 20px rgba(0, 255, 255, 0.35)',
              }}
            >
              <svg width="20" height="20" viewBox="0 0 16 16" fill="none">
                <path d="M2 12L6 7L9 10L14 4" stroke="white" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                <circle cx="14" cy="4" r="1.5" fill="white" />
              </svg>
            </div>
            <span className="text-2xl font-extrabold tracking-tight gradient-text">EquityLens</span>
          </div>

          <div className="mb-2">
            <span
              className="text-xs font-mono font-semibold tracking-widest uppercase px-3 py-1 rounded-full"
              style={{
                background: 'rgba(0, 255, 255, 0.08)',
                border: '1px solid rgba(0, 255, 255, 0.2)',
                color: 'rgba(0, 255, 255, 0.9)',
              }}
            >
              Powered by ML + NLP
            </span>
          </div>
          <h1 className="text-4xl sm:text-5xl font-extrabold text-center mt-4 mb-3 leading-tight tracking-tight">
            <span className="gradient-text">Financial Intelligence</span>
            <br />
            <span className="text-gray-300 text-3xl sm:text-4xl font-bold">at your fingertips</span>
          </h1>
          <p className="text-gray-500 text-center text-sm mb-8 max-w-md mx-auto leading-relaxed">
            Price momentum, news sentiment, and a tested model, shown side by side.
          </p>
          <SearchBar onSearch={search} isLoading={isAnyLoading} />
        </div>

        {/* View switch */}
        <div className="flex gap-6 mb-5 border-b border-white/10" role="tablist">
          {[['research', 'Research'], ['compare', 'Compare']].map(([id, label]) => (
            <button
              key={id}
              role="tab"
              aria-selected={view === id}
              onClick={() => setView(id)}
              className={`pb-2 text-sm ${view === id ? 'text-white border-b-2 border-indigo-400' : 'text-gray-500 hover:text-gray-300'}`}
            >
              {label}
            </button>
          ))}
        </div>

        {view === 'compare' && <ErrorBoundary><CompareView watchlist={watchlist} /></ErrorBoundary>}

        {view === 'research' && (<ErrorBoundary>
        <Watchlist list={watchlist.list} onSelect={openTicker} onRemove={watchlist.remove} />

        {/* Active ticker badge */}
        {activeTicker && (
          <div className="flex items-center gap-2.5 mb-7 animate-fade-in-up-1">
            <div
              className="w-1.5 h-1.5 rounded-full bg-accent"
              style={{ boxShadow: '0 0 6px rgba(0,255,255,0.8)' }}
            />
            <span className="text-sm text-gray-500">Showing results for</span>
            <span
              className="font-mono font-bold text-sm px-2.5 py-0.5 rounded-lg"
              style={{
                background: 'rgba(0,255,255,0.1)',
                border: '1px solid rgba(0,255,255,0.25)',
                color: '#00FFFF',
              }}
            >
              {activeTicker}
            </span>
            {isAnyLoading && (
              <span className="text-xs text-gray-700 animate-pulse ml-1">Analyzing...</span>
            )}
            <button
              onClick={() => watchlist.toggle(activeTicker)}
              aria-pressed={watchlist.has(activeTicker)}
              disabled={!watchlist.has(activeTicker) && watchlist.full}
              className="ml-2 text-xs px-2 py-0.5 rounded text-gray-300 hover:text-white disabled:opacity-40"
              style={{ border: '1px solid rgba(255,255,255,0.15)' }}
              title={watchlist.full && !watchlist.has(activeTicker) ? 'Watchlist is full (20)' : ''}
            >
              {watchlist.has(activeTicker) ? '★ Watching' : '☆ Watch'}
            </button>
          </div>
        )}

        {/* Empty state */}
        {!hasResults && !isAnyLoading && <HeroEmpty />}

        {/* Results */}
        {(hasResults || isAnyLoading) && (
          <div className="space-y-6">
            {/* Price chart — full width */}
            <div className="animate-fade-in-up-1">
              <PriceChart
                data={data.stock}
                loading={loading.stock}
                error={errors.stock}
                onRetry={() => retry('stock')}
              />
            </div>

            {/* StatsCard — full width, after price chart (added by another agent) */}
            <div className="animate-fade-in-up-2">
              <Suspense fallback={null}>
                <StatsCardLazy
                  data={data.stock}
                  loading={loading.stock}
                  error={errors.stock}
                />
              </Suspense>
            </div>

            <SignalBreakdown data={data} loading={loading} errors={errors} onRetry={retry} />

            {/* Sentiment over time, against price */}
            <SentimentPriceChart
              stock={data.stock}
              sentiment={data.sentiment}
              loading={loading.stock || loading.sentiment}
              error={errors.stock || errors.sentiment}
            />

            <div className="section-divider" />

            {/* Sentiment: full width, it carries a headline list */}
            <SentimentSection
              data={data.sentiment}
              loading={loading.sentiment}
              error={errors.sentiment}
              onRetry={() => retry('sentiment')}
            />

            <PredictionCard
              data={data.prediction}
              loading={loading.prediction}
              error={errors.prediction}
              onRetry={() => retry('prediction')}
            />
          </div>
        )}
        </ErrorBoundary>)}
      </main>

      {/* Footer */}
      <footer
        className="mt-20 py-8"
        style={{
          borderTop: '1px solid rgba(0, 255, 255, 0.08)',
          background: 'linear-gradient(to bottom, transparent, rgba(0,255,255,0.03))',
        }}
      >
        <div className="max-w-6xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <div
              className="w-5 h-5 rounded flex items-center justify-center"
              style={{ background: 'linear-gradient(135deg, #6366f1, #8b5cf6)' }}
            >
              <svg width="10" height="10" viewBox="0 0 16 16" fill="none">
                <path d="M2 12L6 7L9 10L14 4" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </div>
            <span className="text-xs font-semibold text-gray-600">EquityLens</span>
          </div>
          <p className="text-xs text-gray-700 text-center">
            For educational purposes only. Not financial advice. Data may be delayed.
          </p>
          <span className="text-xs font-mono text-gray-700">v1.0</span>
        </div>
      </footer>
    </div>
  )
}
