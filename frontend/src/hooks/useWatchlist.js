import { useState, useCallback } from 'react'

const KEY = 'equitylens_watchlist'
const MAX = 20
// A first visit starts with a few well-known stocks so Home has something real to show.
const STARTER = ['AAPL', 'MSFT', 'NVDA', 'TSLA', 'JPM']

function load() {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw === null) return STARTER // an emptied list is saved as [], so it stays empty
    const v = JSON.parse(raw)
    return Array.isArray(v) ? v.filter((t) => typeof t === 'string').slice(0, MAX) : []
  } catch {
    return STARTER // storage unavailable (private mode, blocked): the list just won't persist
  }
}

function save(list) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list))
  } catch {}
}

export function useWatchlist() {
  const [list, setList] = useState(load)

  const update = useCallback((fn) => {
    setList((prev) => {
      const next = fn(prev)
      save(next)
      return next
    })
  }, [])

  const add = useCallback((t) => update((p) => (p.includes(t) || p.length >= MAX ? p : [...p, t])), [update])
  const remove = useCallback((t) => update((p) => p.filter((x) => x !== t)), [update])
  const toggle = useCallback((t) => update((p) => (p.includes(t) ? p.filter((x) => x !== t) : p.length >= MAX ? p : [...p, t])), [update])

  return { list, add, remove, toggle, has: (t) => list.includes(t), full: list.length >= MAX }
}
