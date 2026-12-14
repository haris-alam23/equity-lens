import LoadingCard from './LoadingCard'

/** Two-sided probability bar: green fills from left (up%), red fills from right (down%) */
function ProbabilityBar({ probUp, probDown }) {
  return (
    <div>
      <div className="flex justify-between mb-1.5">
        <span className="text-xs font-semibold" style={{ color: '#22c55e' }}>
          Up {probUp.toFixed(1)}%
        </span>
        <span className="text-xs font-semibold" style={{ color: '#ef4444' }}>
          Down {probDown.toFixed(1)}%
        </span>
      </div>
      <div
        className="w-full h-4 rounded-full overflow-hidden flex"
        style={{ background: '#050A30' }}
      >
        <div
          className="h-full transition-all duration-700"
          style={{
            width: `${probUp}%`,
            background: 'linear-gradient(90deg, #16a34a, #22c55e)',
            borderRadius: probUp >= 99 ? '9999px' : '9999px 0 0 9999px',
          }}
        />
        <div
          className="h-full transition-all duration-700"
          style={{
            width: `${probDown}%`,
            background: 'linear-gradient(90deg, #ef4444, #b91c1c)',
            borderRadius: probDown >= 99 ? '9999px' : '0 9999px 9999px 0',
          }}
        />
      </div>
      {/* Center marker */}
      <div className="relative h-1 mt-0.5">
        <div
          className="absolute top-0 bottom-0 w-px bg-gray-600"
          style={{ left: '50%' }}
        />
      </div>
    </div>
  )
}

/** Horizontal mini bar chart for feature importances using inline div widths */
function FeatureImportanceChart({ features }) {
  if (!features || features.length === 0) return null

  // Scale bars relative to the max importance so the top bar is full-width
  const maxImp = features[0].importance

  return (
    <div>
      <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-3">
        Feature Importance
      </p>
      <div className="space-y-2.5">
        {features.map(({ feature, importance }) => {
          const pct = maxImp > 0 ? (importance / maxImp) * 100 : 0
          const displayPct = (importance * 100).toFixed(1)
          return (
            <div key={feature}>
              <div className="flex justify-between mb-1">
                <span className="text-xs text-gray-400">{feature}</span>
                <span className="text-xs font-mono text-gray-500">{displayPct}%</span>
              </div>
              <div
                className="w-full rounded-full overflow-hidden"
                style={{ height: '5px', background: '#050A30' }}
              >
                <div
                  className="h-full rounded-full transition-all duration-700"
                  style={{
                    width: `${pct}%`,
                    background: 'linear-gradient(90deg, #0000FF, #00FFFF)',
                  }}
                />
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

function Stat({ label, value, sub }) {
  return (
    <div>
      <p className="text-xs text-gray-500">{label}</p>
      <p className="text-lg font-mono font-semibold text-gray-200">{value}</p>
      {sub && <p className="text-xs text-gray-600">{sub}</p>}
    </div>
  )
}

const pct = (x) => `${(x * 100).toFixed(1)}%`

export default function PredictionCard({ data, loading, error }) {
  if (loading) return <LoadingCard type="prediction" />
  if (error) return <ErrorCard message={error} />
  if (!data) return null

  const { prediction, prob_up, prob_down, feature_importance, evaluation: ev, as_of } = data
  const noEdge = !ev.has_edge

  return (
    <div className="card animate-fade-in-up-5">
      <h3 className="text-xs font-semibold tracking-widest mb-4 uppercase" style={{ color: 'rgba(99,102,241,0.7)' }}>
        Next-Day Direction Model
      </h3>

      {/* Verdict first: this is the honest headline */}
      <p
        className="text-sm px-3 py-2 rounded mb-4"
        style={{
          background: noEdge ? 'rgba(245,158,11,0.1)' : 'rgba(34,197,94,0.1)',
          color: noEdge ? '#f59e0b' : '#22c55e',
        }}
      >
        {ev.verdict}
      </p>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-5">
        <Stat label="Model accuracy" value={pct(ev.accuracy)} sub={`mean of ${ev.n_folds} folds`} />
        <Stat label="Baseline" value={pct(ev.baseline_accuracy)} sub="always predict majority class" />
        <Stat label="Test days" value={ev.test_days.toLocaleString()} sub="walk-forward, out of sample" />
        <Stat label="Edge" value={`${ev.edge > 0 ? '+' : ''}${(ev.edge * 100).toFixed(1)} pts`} sub={`noise ±${(ev.noise_band * 100).toFixed(1)}`} />
      </div>

      {/* Latest model output, shown plainly and muted when there is no edge */}
      <div
        className="p-4 rounded-xl border mb-3"
        style={{ background: 'rgba(5, 10, 48, 0.6)', borderColor: 'rgba(0, 255, 255, 0.1)', opacity: noEdge ? 0.75 : 1 }}
      >
        <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1">
          Model output for the day after {as_of}
        </p>
        <p className="text-sm text-gray-300 mb-3">
          Leans <span className="font-semibold">{prediction}</span>
          {noEdge && ' — but this model has not shown it beats guessing, so treat this as noise.'}
        </p>
        <ProbabilityBar probUp={prob_up} probDown={prob_down} />
      </div>

      {feature_importance?.length > 0 && (
        <div
          className="p-4 rounded-xl border mb-3"
          style={{ background: 'rgba(5, 10, 48, 0.6)', borderColor: 'rgba(0, 255, 255, 0.1)' }}
        >
          <FeatureImportanceChart features={feature_importance} />
        </div>
      )}

      <details className="mt-3">
        <summary className="text-xs text-gray-500 cursor-pointer hover:text-gray-300">About this model</summary>
        <div className="text-xs text-gray-500 leading-relaxed mt-2 space-y-2">
          <p>
            <span className="text-gray-400">What it predicts:</span> whether the next trading day's close will be
            higher than today's close. One Random Forest per ticker.
          </p>
          <p>
            <span className="text-gray-400">Inputs:</span> {ev.features.join(', ')}. All come from price and volume
            history. News sentiment is not an input; it has no history to train on and is shown separately.
          </p>
          <p>
            <span className="text-gray-400">How it was tested:</span> walk-forward validation. The model trains on
            the past, is scored on the next block of days it has never seen, then the window expands and repeats
            ({ev.n_folds} folds, {ev.test_days.toLocaleString()} test days, trained on {ev.training_days.toLocaleString()} days
            in total). The baseline always predicts the most common direction in the training data
            ({pct(ev.pct_up_days)} of days were up).
          </p>
          <p>
            <span className="text-gray-400">Limits:</span> daily direction is close to a coin flip, so a few points
            above or below the baseline is within noise (about ±{(ev.noise_band * 100).toFixed(1)} points here).
            Extra features (RSI, MACD, volume change, market return from SPY) were tested on 12 tickers and did not
            improve results out of sample, so they are not used. Fees, slippage and regime changes are ignored.
            Not financial advice.
          </p>
        </div>
      </details>
    </div>
  )
}

function ErrorCard({ message }) {
  return (
    <div className="card border-red-900/40 bg-red-950/20">
      <p className="text-sm text-red-400">{message}</p>
    </div>
  )
}
