const NA = 'Not available'

const volume = (v) => (v == null ? NA : v >= 1e9 ? `${(v / 1e9).toFixed(1)}B` : v >= 1e6 ? `${(v / 1e6).toFixed(1)}M` : v.toLocaleString())

const dollars = (v) => `$${v.toFixed(2)}`
const day = (iso) => new Date(`${iso}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })

// "None" only when the price history shows no dividend in the past year. If that could not be
// worked out, it says so instead of guessing.
function dividendRow(s) {
  if (s.dividend_paid === true && s.dividend_yield != null) {
    return ['Dividend yield', `${s.dividend_yield.toFixed(2)}%`, `${dollars(s.dividend_12m)} a share paid in the past 12 months, over today’s price`]
  }
  if (s.dividend_paid === false) return ['Dividend yield', 'None', 'No dividend was paid in the past 12 months']
  return ['Dividend yield', NA, 'Yearly payout as a share of the price']
}

export default function KeyNumbers({ stock }) {
  const s = stock.stats || {}
  const rows = [
    ['Market size', s.market_cap ?? NA, 'What all its shares are worth together'],
    ['Price to profit (P/E)', s.pe_ratio ?? (s.eps < 0 ? 'Not profitable' : NA), 'Price divided by yearly profit per share'],
    dividendRow(s),
    ['Average daily volume', volume(s.avg_volume), 'Shares traded on a typical day, over the past year'],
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
          <p className="sub">{s.range_partial ? `The lowest and highest price since ${day(s.range_from)}, the first day of price history, and where it is now` : 'The lowest and highest price in the past year, and where it is now'}</p>
        </>
      )}
      {s.sec?.used?.length > 0 && (
        <p className="sub mt-4">
          Estimated from SEC filings: {[
            s.sec.used.includes('market_cap') && s.sec.shares_as_of && `shares outstanding as of ${day(s.sec.shares_as_of)}, times today’s price`,
            s.sec.used.some((u) => u !== 'market_cap') && s.sec.eps_end && `earnings per share for the ${s.sec.eps_basis === 'fiscal year' ? 'fiscal year' : '12 months'} ended ${day(s.sec.eps_end)}`,
          ].filter(Boolean).join('; ')}.
        </p>
      )}
      {s.details_error && !s.sec?.used?.length && (
        <p className="sub mt-4">Yahoo’s company details didn’t load, so market size and P/E are not available.</p>
      )}
      <p className="sub mt-4">
        The price range, volume and dividend are worked out from the past year of daily prices from Yahoo Finance. Market size and P/E come from Yahoo’s company details.
      </p>
    </aside>
  )
}
