// Shared error and empty states, so every panel says what happened in the same way.
export function ErrorCard({ title, message, onRetry }) {
  return (
    <div role="alert" className="card" style={{ borderColor: 'var(--neg)', background: 'var(--ground)' }}>
      {title && <h3 className="text-xs font-semibold tracking-widest uppercase mb-2 text-mute">{title}</h3>}
      <p className="text-sm text-neg">{message}</p>
      {onRetry && (
        <button type="button" onClick={onRetry} className="chip mt-3">
          Try again
        </button>
      )}
    </div>
  )
}

export function EmptyCard({ title, message }) {
  return (
    <div className="card">
      {title && <h3 className="text-xs font-semibold tracking-widest uppercase mb-2 text-mute">{title}</h3>}
      <p className="text-sm text-mute">{message}</p>
    </div>
  )
}
