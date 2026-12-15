import { useState } from 'react'
import { loadRecent } from '../lib/recent'

const SUGGESTIONS = ['AAPL', 'MSFT', 'NVDA', 'TSLA']

export default function SearchBar({ onSearch, current }) {
  const [input, setInput] = useState('')
  const recent = loadRecent()
  const chips = recent.length ? recent : SUGGESTIONS

  const submit = (e) => {
    e.preventDefault()
    const t = input.trim().toUpperCase()
    if (!t) return
    setInput('')
    onSearch(t)
  }

  return (
    <>
      <form className="rsearch" role="search" aria-label="Stock lookup" onSubmit={submit}>
        <svg width="20" height="20" viewBox="0 0 16 16" aria-hidden="true">
          <circle cx="7" cy="7" r="5" fill="none" stroke="#93B8A6" strokeWidth="1.6" />
          <path d="M11 11l3.5 3.5" stroke="#93B8A6" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          aria-label="Look up any stock by ticker"
          placeholder="Look up any ticker"
          autoComplete="off"
          spellCheck={false}
          enterKeyHint="search"
        />
        {input.trim() && <button type="submit" className="btn-solid">Look up</button>}
      </form>
      <div className="rtry">
        {recent.length ? 'Viewed recently' : 'Try'}
        {chips.map((t) => (
          <button key={t} type="button" className="chip" aria-pressed={t === current} onClick={() => onSearch(t)}>{t}</button>
        ))}
      </div>
    </>
  )
}
