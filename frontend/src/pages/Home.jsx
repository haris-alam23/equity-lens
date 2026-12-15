import Watchlist from '../components/Watchlist'

// Placeholder until stage 2 (chart, watchlist panel, news feed, model section).
export default function Home({ watchlist, onOpen }) {
  return (
    <div className="space-y-5">
      <h1 className="title">Your stocks</h1>
      <p className="text-mute">The dashboard is being rebuilt. For now, open a stock from your watchlist or look one up.</p>
      <Watchlist list={watchlist.list} onSelect={onOpen} onRemove={watchlist.remove} />
      <a className="btn-solid" href="#research">Go to Research</a>
    </div>
  )
}
