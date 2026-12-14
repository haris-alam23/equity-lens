// Shared error and empty states, so every panel says what happened in the same way.
export function ErrorCard({ title, message, onRetry }) {
  return (
    <div role="alert" className="card" style={{ borderColor: 'rgba(239, 68, 68, 0.2)', background: 'rgba(239, 68, 68, 0.05)' }}>
      {title && <h3 className="text-xs font-semibold tracking-widest uppercase mb-2 text-gray-400">{title}</h3>}
      <p className="text-sm text-red-400">{message}</p>
      {onRetry && (
        <button onClick={onRetry} className="mt-3 text-xs px-3 py-1 rounded text-gray-300 hover:text-white" style={{ border: '1px solid rgba(255,255,255,0.15)' }}>
          Try again
        </button>
      )}
    </div>
  )
}

export function EmptyCard({ title, message }) {
  return (
    <div className="card">
      {title && <h3 className="text-xs font-semibold tracking-widest uppercase mb-2 text-gray-400">{title}</h3>}
      <p className="text-sm text-gray-400">{message}</p>
    </div>
  )
}
