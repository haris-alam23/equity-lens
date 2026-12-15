export default function Watchlist({ list, onSelect, onRemove, actionLabel = 'Open' }) {
  return (
    <div className="flex flex-wrap items-center gap-2 mb-6">
      <span className="text-xs text-mute">Watchlist</span>
      {list.length === 0 ? (
        <span className="text-xs text-mute">Empty. Use ☆ Watch next to a ticker to save it in this browser.</span>
      ) : (
        list.map((t) => (
          <span key={t} className="inline-flex items-center rounded-md text-xs font-mono"
                style={{ border: '1px solid var(--line)' }}>
            <button
              onClick={() => onSelect(t)}
              title={`${actionLabel} ${t}`}
              className="px-2 py-1 text-ink hover:text-ink"
            >
              {t}
            </button>
            <button
              onClick={() => onRemove(t)}
              aria-label={`Remove ${t} from watchlist`}
              className="px-1.5 py-1 text-mute hover:text-ink"
            >
              ×
            </button>
          </span>
        ))
      )}
    </div>
  )
}
