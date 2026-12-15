import { useEffect, useState } from 'react'
import { fetchModelSummary, errorMessage } from '../../api/client'
import { shortDay, marketDay } from '../../lib/format'

// The verdict is worked out from the saved results, never written in advance.
export function verdict(tickers) {
  const n = tickers.length
  const winners = tickers.filter((t) => t.has_edge).map((t) => t.ticker)
  const ahead = tickers.filter((t) => !t.has_edge && t.accuracy > t.baseline_accuracy).map((t) => t.ticker)
  let text = winners.length
    ? `${winners.length === n ? 'Yes' : 'Only partly'}. For ${winners.length} of ${n} stocks (${winners.join(', ')}) the model beats always guessing the usual direction by more than chance would.`
    : `No. For none of the ${n} stocks tested does the model do reliably better than always guessing the usual direction. Read it as a check on the news, not a tip.`
  if (ahead.length) text += ` Where the model is ahead for ${ahead.join(', ')}, the gap is small enough to be luck.`
  return text
}

const pc = (v) => `${(v * 100).toFixed(1)}%`

export default function ModelCheck() {
  const [state, setState] = useState({ loading: true })
  const load = () => {
    setState({ loading: true })
    fetchModelSummary()
      .then((r) => setState({ data: r.data }))
      .catch((err) => setState({ error: errorMessage(err) }))
  }
  useEffect(load, [])

  const rows = state.data?.tickers || []
  const values = rows.flatMap((t) => [t.accuracy * 100, t.baseline_accuracy * 100])
  // 44 to 56 percent, widened (evenly around 50) only if a result falls outside it.
  const half = Math.ceil(Math.max(6, ...values.map((v) => Math.abs(v - 50))))
  const x = (v) => `${((v * 100 - (50 - half)) / (2 * half)) * 100}%`

  return (
    <section className="model" aria-labelledby="model-title">
      <div className="mtxt">
        <h2 id="model-title">Does the model beat guessing?</h2>
        {state.loading && <p role="status" className="text-mute">Loading the test results…</p>}
        {state.error && <p role="alert">{state.error} <button type="button" className="chip" onClick={load}>Retry</button></p>}
        {rows.length > 0 && <p>{verdict(rows)}</p>}
      </div>
      {rows.length > 0 && (
        <div className="mplot">
          {rows.map((t) => (
            <div className="mr" key={t.ticker}>
              <b>{t.ticker}</b>
              <span className="mt" role="img" aria-label={`${t.ticker}: model ${pc(t.accuracy)}, usual-direction guess ${pc(t.baseline_accuracy)}`}>
                <i className="mid" />
                <i className="g" style={{ left: x(t.baseline_accuracy) }} />
                <i className="m" style={{ left: x(t.accuracy) }} />
              </span>
              <span>{pc(t.accuracy)} vs {pc(t.baseline_accuracy)}</span>
            </div>
          ))}
          <div className="mx"><span /><span className="ax"><span>{50 - half}%</span><span>50%</span><span>{50 + half}%</span></span><span /></div>
          <p className="mkey">
            <span><i />Model</span>
            <span><i className="hollow" />Always guessing the usual direction</span>
            <span>Each stock tested over {rows[0].test_days.toLocaleString()} days</span>
          </p>
          <p className="fine">
            A fixed set of test stocks, not your watchlist. Results saved {shortDay(marketDay(new Date(state.data.generated_at)))}.
          </p>
        </div>
      )}
    </section>
  )
}
