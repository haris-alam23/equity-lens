import SearchBar from '../components/SearchBar'
import Watchlist from '../components/Watchlist'
import PriceChart from '../components/PriceChart'
import StatsCard from '../components/StatsCard'
import SignalBreakdown from '../components/SignalBreakdown'
import SentimentPriceChart from '../components/SentimentPriceChart'
import SentimentSection from '../components/SentimentSection'
import PredictionCard from '../components/PredictionCard'
import { EmptyCard } from '../components/StateCard'

// The existing research view on the new tokens. Its layout is rebuilt in stage 3.
export default function Research({ stockData, watchlist, onOpen }) {
  const { data, loading, errors, activeTicker, isAnyLoading, hasResults, retry } = stockData

  return (
    <div className="space-y-6">
      <SearchBar onSearch={onOpen} isLoading={isAnyLoading} />
      <Watchlist list={watchlist.list} onSelect={onOpen} onRemove={watchlist.remove} />

      {activeTicker && (
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="title">{activeTicker}</h1>
          <button
            className="chip"
            onClick={() => watchlist.toggle(activeTicker)}
            aria-pressed={watchlist.has(activeTicker)}
            disabled={!watchlist.has(activeTicker) && watchlist.full}
            title={watchlist.full && !watchlist.has(activeTicker) ? 'Watchlist is full (20)' : undefined}
          >
            {watchlist.has(activeTicker) ? '★ Watching' : '☆ Watch'}
          </button>
          <span role="status" className="text-sm text-mute">{isAnyLoading ? 'Loading…' : ''}</span>
        </div>
      )}

      {!hasResults && !isAnyLoading && <EmptyCard message="Look up a ticker to see its price, news and model test." />}

      {(hasResults || isAnyLoading) && (
        <>
          <PriceChart data={data.stock} loading={loading.stock} error={errors.stock} onRetry={() => retry('stock')} />
          <StatsCard data={data.stock} loading={loading.stock} />
          <SignalBreakdown data={data} loading={loading} errors={errors} onRetry={retry} />
          <SentimentPriceChart
            stock={data.stock}
            sentiment={data.sentiment}
            loading={loading.stock || loading.sentiment}
            error={errors.stock || errors.sentiment}
          />
          <SentimentSection data={data.sentiment} loading={loading.sentiment} error={errors.sentiment} onRetry={() => retry('sentiment')} />
          <PredictionCard data={data.prediction} loading={loading.prediction} error={errors.prediction} onRetry={() => retry('prediction')} />
        </>
      )}
    </div>
  )
}
