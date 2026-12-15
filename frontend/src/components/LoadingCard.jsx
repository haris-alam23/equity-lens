// One skeleton for every panel, with the reason announced to screen readers.
export default function LoadingCard({ title = 'Loading…' }) {
  return (
    <div className="card" role="status">
      <p className="text-mute mb-4">{title}</p>
      <div className="space-y-3" aria-hidden="true">
        <div className="shimmer h-4 w-full rounded" />
        <div className="shimmer h-4 w-4/5 rounded" />
        <div className="shimmer h-24 w-full rounded-2xl" />
      </div>
    </div>
  )
}
