import { useState } from 'react'
import { longDay, shortDay, percent } from '../../lib/format'
import { spread } from '../../lib/dashboard'

const W = 900
const H = 300

function ticks(min, max) {
  const step = [0.5, 1, 2, 5, 10, 20, 50, 100].find((s) => (max - min) / s <= 6) || 200
  const out = []
  for (let t = Math.ceil(min / step) * step; t <= max; t += step) out.push(t)
  return out
}

// Every watchlist stock as % price change over the window, drawn as plain SVG.
export default function OverviewChart({ days, series, active, day, onDay, period = '30 days' }) {
  const [height, setHeight] = useState(340)
  const measure = (el) => el && el.clientHeight && el.clientHeight !== height && setHeight(el.clientHeight)

  const all = series.flatMap((s) => s.pct)
  let min = Math.min(0, ...all)
  let max = Math.max(0, ...all)
  const pad = (max - min || 1) * 0.1
  min -= pad
  max += pad
  const n = days.length
  const x = (i) => ((i + 0.5) / n) * 100
  const y = (v) => ((max - v) / (max - min)) * 100
  const d = day ?? n - 1
  const color = (s) => (s.ticker === active ? 'var(--ink)' : s.pct[n - 1] >= 0 ? 'var(--pos)' : 'var(--neg)')
  const labelY = spread(series.map((s) => (y(s.pct[n - 1]) / 100) * height), 20, height)
  const closed = series.length > 0 && series.every((s) => s.closed[d])

  const scrub = (e) => {
    const r = e.currentTarget.getBoundingClientRect()
    if (e.clientX < r.left || e.clientX > r.right) return
    onDay(Math.max(0, Math.min(n - 1, Math.floor(((e.clientX - r.left) / r.width) * n))))
  }
  const keys = (e) => {
    const next = { ArrowLeft: d - 1, ArrowRight: d + 1, Home: 0, End: n - 1 }[e.key]
    if (next === undefined) return
    e.preventDefault()
    onDay(Math.max(0, Math.min(n - 1, next)))
  }

  return (
    <div className="chart">
      <div className="read">
        <b>{day == null ? 'Today, ' : ''}{longDay(days[d])}</b>
        <span>Change in price since {shortDay(days[0])}{closed ? ' · market closed' : ''}</span>
      </div>
      <div
        className="plot hp"
        ref={measure}
        style={series.length > 14 ? { height: series.length * 22 } : undefined}
        role="slider"
        tabIndex={0}
        aria-label="Day shown on the chart"
        aria-valuemin={0}
        aria-valuemax={n - 1}
        aria-valuenow={d}
        aria-valuetext={`${longDay(days[d])}: ${series.map((s) => `${s.ticker} ${percent(s.pct[d])}`).join(', ')}`}
        onPointerMove={scrub}
        onPointerDown={scrub}
        onPointerLeave={() => onDay(null)}
        onKeyDown={keys}
        onBlur={() => onDay(null)}
      >
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
          {ticks(min, max).map((t) => (
            <line key={t} x1="0" x2={W} y1={(y(t) / 100) * H} y2={(y(t) / 100) * H} stroke="#E4EEEA"
              strokeOpacity={t === 0 ? 0.35 : 0.1} strokeDasharray={t === 0 ? '6 6' : undefined} vectorEffect="non-scaling-stroke" />
          ))}
          {/* the highlighted line is drawn last, on top */}
          {[...series].sort((a, b) => (a.ticker === active) - (b.ticker === active)).map((s) => (
            <path key={s.ticker} data-line={s.ticker} fill="none" stroke={color(s)}
              strokeOpacity={s.ticker === active ? 1 : 0.55} strokeWidth={s.ticker === active ? 3.6 : 2}
              strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke"
              d={`M${s.pct.map((v, i) => `${((x(i) / 100) * W).toFixed(1)} ${((y(v) / 100) * H).toFixed(1)}`).join(' L')}`} />
          ))}
        </svg>
        {ticks(min, max).map((t) => (
          <span key={t} className="tl" aria-hidden="true" style={{ top: `${y(t)}%` }}>{t === 0 ? '0' : percent(t).replace('.0%', '%').replace('%', '')}%</span>
        ))}
        {day != null && <i className="cross" style={{ left: `${x(d)}%` }} />}
        {series.map((s, i) => (
          <span key={s.ticker} aria-hidden="true">
            <i className={`pd${s.ticker === active ? ' big' : ''}`} style={{ left: `${x(d)}%`, top: `${y(s.pct[d])}%`, background: color(s) }} />
            <span className="lbl" style={{ top: labelY[i], color: color(s) }}>{s.ticker} <b>{percent(s.pct[d])}</b></span>
          </span>
        ))}
      </div>
      <div className="ends">
        <span className="from">{shortDay(days[0])}</span>
        <span className="mid">How much each price changed</span>
        <span className="to">{shortDay(days[n - 1])}</span>
      </div>
      <div className="key">
        <span>
          <span className="lg"><i style={{ background: 'var(--pos)' }} />Up over {period}</span>
          <span className="lg"><i style={{ background: 'var(--neg)' }} />Down</span>
          <span className="lg"><i style={{ background: 'var(--ink)', height: 5 }} />The stock you point at</span>
        </span>
      </div>
    </div>
  )
}
