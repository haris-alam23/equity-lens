import { useState, useRef } from 'react'
import { loadRecent, saveRecent, withRecent } from '../lib/recent'

export default function SearchBar({ onSearch, isLoading }) {
  const [input, setInput] = useState('')
  const [recent, setRecent] = useState(loadRecent)
  const [focused, setFocused] = useState(false)
  const inputRef = useRef(null)

  const suggestions = ['AAPL', 'TSLA', 'MSFT', 'NVDA', 'AMZN', 'GOOGL']

  const addToRecent = (ticker) => {
    setRecent((prev) => {
      const next = withRecent(prev, ticker)
      saveRecent(next)
      return next
    })
  }

  const removeFromRecent = (ticker, e) => {
    e.stopPropagation()
    setRecent((prev) => {
      const next = prev.filter((t) => t !== ticker)
      saveRecent(next)
      return next
    })
  }

  const handleSubmit = (e) => {
    e.preventDefault()
    const t = input.trim().toUpperCase()
    if (t) {
      addToRecent(t)
      onSearch(t)
    }
  }

  const handleChipClick = (ticker) => {
    setInput(ticker)
    addToRecent(ticker)
    onSearch(ticker)
    inputRef.current?.blur()
  }

  const handleSuggestionClick = (s) => {
    setInput(s)
    addToRecent(s)
    onSearch(s)
  }

  const showRecent = (focused || recent.length > 0) && recent.length > 0

  return (
    <div className="max-w-3xl">
      <form onSubmit={handleSubmit} className="flex gap-3">
        <input
          ref={inputRef}
          type="text"
          aria-label="Look up a ticker"
          value={input}
          onChange={(e) => setInput(e.target.value.toUpperCase())}
          onFocus={() => setFocused(true)}
          onBlur={() => setTimeout(() => setFocused(false), 150)}
          placeholder="Look up a ticker"
          className="flex-1 min-w-0 min-h-[60px] rounded-full px-6 bg-surface text-lg placeholder:text-mute"
          disabled={isLoading}
          spellCheck={false}
          autoComplete="off"
        />
        <button type="submit" disabled={isLoading || !input.trim()} className="btn-solid whitespace-nowrap">
          {isLoading ? (
            <span className="flex items-center gap-2"><Spinner size={14} /> Loading</span>
          ) : (
            'Look up'
          )}
        </button>
      </form>

      {showRecent && (
        <div className="mt-3 flex flex-wrap items-center gap-2 text-sm text-mute">
          Viewed recently
          {recent.map((ticker) => (
            <span key={ticker} className="inline-flex">
              <button type="button" onClick={() => handleChipClick(ticker)} disabled={isLoading} className="chip text-ink" style={{ borderRadius: '999px 0 0 999px' }}>
                {ticker}
              </button>
              <button type="button" onClick={(e) => removeFromRecent(ticker, e)} aria-label={`Forget ${ticker}`} className="chip" style={{ borderRadius: '0 999px 999px 0', borderLeft: 0, padding: 0 }}>
                ×
              </button>
            </span>
          ))}
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-2 text-sm text-mute">
        Try
        {suggestions.map((s) => (
          <button key={s} type="button" onClick={() => handleSuggestionClick(s)} disabled={isLoading} className="chip text-ink">
            {s}
          </button>
        ))}
      </div>
    </div>
  )
}

function Spinner({ size = 16 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      className="animate-spin"
      fill="none"
    >
      <circle cx="8" cy="8" r="6" stroke="currentColor" strokeOpacity="0.25" strokeWidth="2" />
      <path d="M14 8a6 6 0 0 0-6-6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  )
}
