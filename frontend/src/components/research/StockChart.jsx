import { useState } from 'react'
import { longDay, shortDay, signed } from '../../lib/format'
import { dailyMap } from '../../lib/dashboard'
import { sentimentColor, toneColor } from '../../lib/sentimentColor'

const W = 900
const H = 300

// Price line and area with each day's news color directly underneath, on the same x positions.
export default function StockChart({ name, days, aligned, news, newsError, newsIdle }) {
  const [day, setDay] = useState(null)
  const n = days.length
  const d = day ?? n - 1
  const byDay = dailyMap(news)

  const known = aligned.close.filter((c) => c != null)
  const low = Math.min(...known)
  const high = Math.max(...known)
  const pad = (high - low || high * 0.02) * 0.12
  const x = (i) => ((i + 0.5) / n) * W
  const y = (v) => ((high + pad - v) / (high - low + 2 * pad)) * H
  const points = aligned.close.map((c, i) => (c == null ? null : [x(i), y(c)])).filter(Boolean)
  const line = `M${points.map(([px, py]) => `${px.toFixed(1)} ${py.toFixed(1)}`).join(' L')}`
  const area = `${line} L${points[points.length - 1][0]} ${H} L${points[0][0]} ${H} Z`

  const price = aligned.close[d]
  const mood = byDay.get(days[d])
  const moodText = mood
    ? `${signed(mood.avg_score)} from ${mood.count} headline${mood.count === 1 ? '' : 's'}`
    : news ? 'no news' : newsError ? 'unavailable' : newsIdle ? 'not scored yet' : 'loading…'

  const move = (i) => setDay(Math.max(0, Math.min(n - 1, i)))
  const scrub = (e) => {
    const r = e.currentTarget.getBoundingClientRect()
    move(Math.floor(((e.clientX - r.left) / r.width) * n))
  }
  const keys = (e) => {
    const next = { ArrowLeft: d - 1, ArrowRight: d + 1, Home: 0, End: n - 1 }[e.key]
    if (next === undefined) return
    e.preventDefault()
    move(next)
  }

  return (
    <div className="chart">
      <div className="read">
        <b>{day == null ? 'Today, ' : ''}{longDay(days[d])}</b>
        <span>Price <b className="text-ink">{price == null ? '–' : `$${price.toFixed(2)}`}</b>{aligned.closed[d] ? ' (market closed)' : ''}</span>
        <span>News <b style={{ color: mood ? toneColor(mood.avg_score) || 'var(--ink)' : 'var(--mute)' }}>{moodText}</b></span>
      </div>
      <div
        className="scrub"
        role="slider"
        tabIndex={0}
        aria-label={`Day shown on the ${name} chart`}
        aria-valuemin={0}
        aria-valuemax={n - 1}
        aria-valuenow={d}
        aria-valuetext={`${longDay(days[d])}: price ${price == null ? 'unknown' : `$${price.toFixed(2)}`}, news ${moodText}`}
        onPointerMove={scrub}
        onPointerDown={scrub}
        onPointerLeave={() => setDay(null)}
        onKeyDown={keys}
        onBlur={() => setDay(null)}
      >
        <div className="plot rp">
          <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
            <defs>
              <linearGradient id="price-area" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#A9CDB8" stopOpacity=".3" />
                <stop offset="1" stopColor="#A9CDB8" stopOpacity="0" />
              </linearGradient>
            </defs>
            {[y(high), y((high + low) / 2), y(low)].map((gy) => (
              <line key={gy} x1="0" x2={W} y1={gy} y2={gy} stroke="#E4EEEA" strokeOpacity=".1" vectorEffect="non-scaling-stroke" />
            ))}
            <path d={area} fill="url(#price-area)" />
            <path d={line} fill="none" stroke="#E4EEEA" strokeWidth="2.6" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
          </svg>
          <span className="edge" style={{ top: `${(y(high) / H) * 100}%` }}>High ${high.toFixed(2)}</span>
          <span className="edge below" style={{ top: `${(y(low) / H) * 100}%` }}>Low ${low.toFixed(2)}</span>
          {day != null && <i className="cross" style={{ left: `${((d + 0.5) / n) * 100}%` }} />}
          {price != null && <i className="dot" style={{ left: `${((d + 0.5) / n) * 100}%`, top: `${(y(price) / H) * 100}%` }} />}
        </div>
        <div className={`ribbon${news ? '' : newsError || newsIdle ? ' off' : ' wait'}`} role="img" aria-label={`${name}: daily news sentiment, last ${n} days`}>
          {days.map((iso, i) => {
            const v = byDay.get(iso)
            const on = day != null && i === d ? ' on' : ''
            return v ? (
              <i key={iso} className={on} style={{ background: sentimentColor(v.avg_score) }} />
            ) : (
              <i key={iso} className={(news ? 'nn' : '') + on} />
            )
          })}
        </div>
      </div>
      <div className="ends plain">
        <span>{shortDay(days[0])}</span>
        <span>Daily news sentiment</span>
        <span>{shortDay(days[n - 1])}</span>
      </div>
      <div className="key">
        <span className="scale">Negative<i />Positive<span className="ml-3"><span className="nn-sw" /> No news</span></span>
        <span>Side by side, not cause and effect.</span>
      </div>
    </div>
  )
}
