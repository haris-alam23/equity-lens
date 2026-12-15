const NA = 'Not available'

const volume = (v) => (v == null ? NA : v >= 1e9 ? `${(v / 1e9).toFixed(1)}B` : v >= 1e6 ? `${(v / 1e6).toFixed(1)}M` : v.toLocaleString())

export default function KeyNumbers({ stock }) {
  const s = stock.stats || {}
  const rows = [
    ['Market size', s.market_cap ?? NA, 'What all its shares are worth together'],
    ['Price to profit (P/E)', s.pe_ratio ?? (s.eps < 0 ? 'Not profitable' : NA), 'Price divided by yearly profit per share'],
    ['Dividend yield', s.dividend_yield == null ? 'Not reported' : `${s.dividend_yield.toFixed(2)}%`, 'Yearly payout as a share of the price'],
    ['Average daily volume', volume(s.avg_volume), 'Shares traded on a typical day'],
  ]
  const lo = s.week_52_low
  const hi = s.week_52_high
  const at = lo != null && hi > lo ? Math.min(100, Math.max(0, ((stock.current_price - lo) / (hi - lo)) * 100)) : null

  return (
    <aside className="wl" aria-labelledby="numbers-title">
      <h2 id="numbers-title">Key numbers</h2>
      <dl className="kn">
        {rows.map(([term, value, meaning]) => (
          <div key={term}>
            <dt>{term}</dt>
            <dd>{value}</dd>
            <dd className="note">{meaning}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-4 font-semibold">52-week range</div>
      {at == null ? (
        <p className="sub">{NA}</p>
      ) : (
        <>
          <div className="rg" role="img" aria-label={`Now $${stock.current_price.toFixed(2)}, between a 52-week low of $${lo.toFixed(2)} and a high of $${hi.toFixed(2)}`}>
            <i style={{ left: `${at}%` }} />
          </div>
          <div className="rgl"><span>${lo.toFixed(2)}</span><span>${hi.toFixed(2)}</span></div>
          <p className="sub">The lowest and highest price in the past year, and where it is now</p>
        </>
      )}
      <p className="sub mt-4">Numbers from Yahoo Finance.</p>
    </aside>
  )
}
