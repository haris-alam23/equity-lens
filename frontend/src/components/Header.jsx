import { useEffect, useRef, useState } from 'react'

const LINKS = [['home', 'Home'], ['research', 'Research'], ['compare', 'Compare']]

function Logo() {
  return (
    <svg width="30" height="30" viewBox="0 0 30 30" aria-hidden="true">
      <circle cx="15" cy="15" r="13" fill="none" stroke="#E4EEEA" strokeWidth="2.5" />
      <rect x="7.5" y="14" width="4.4" height="7" rx="1.3" fill="#F28B7A" />
      <rect x="12.8" y="11" width="4.4" height="10" rx="1.3" fill="#93B8A6" />
      <rect x="18.1" y="7.5" width="4.4" height="13.5" rx="1.3" fill="#86E0BC" />
    </svg>
  )
}

export default function Header({ page, onSearch, onType }) {
  const [query, setQuery] = useState('')
  const input = useRef(null)

  useEffect(() => setQuery(''), [page])

  // "/" focuses the search box, unless the person is already typing somewhere.
  useEffect(() => {
    const onKey = (e) => {
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName) || document.activeElement?.isContentEditable
      if (e.key === '/' && !typing && !e.metaKey && !e.ctrlKey) {
        e.preventDefault()
        input.current?.focus()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])

  const submit = (e) => {
    e.preventDefault()
    const t = query.trim().toUpperCase()
    if (!t) return
    setQuery('')
    onType?.('')
    input.current?.blur()
    onSearch(t)
  }

  // The landing page belongs to Home in the nav, as in the design.
  const current = page === 'landing' ? 'home' : page

  return (
    <header className="wrap bar">
      <a className="brand" href="#" aria-label="EquityLens start page">
        <Logo />
        EquityLens
      </a>
      <nav className="nav" aria-label="Main">
        {LINKS.map(([id, label]) => (
          <a key={id} href={`#${id}`} aria-current={current === id ? 'page' : undefined}>{label}</a>
        ))}
      </nav>
      <form className="find" role="search" aria-label="Quick search" onSubmit={submit}>
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
          <circle cx="7" cy="7" r="5" fill="none" stroke="#93B8A6" strokeWidth="1.8" />
          <path d="M11 11l3.5 3.5" stroke="#93B8A6" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
        <input
          ref={input}
          aria-label="Find a stock by ticker"
          value={query}
          onChange={(e) => { setQuery(e.target.value); onType?.(e.target.value) }}
          placeholder="Find a ticker, e.g. AAPL"
          autoComplete="off"
          spellCheck={false}
          enterKeyHint="search"
        />
        <kbd aria-hidden="true">/</kbd>
      </form>
    </header>
  )
}
