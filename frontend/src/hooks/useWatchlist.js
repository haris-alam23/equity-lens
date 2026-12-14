import { useState, useCallback } from 'react'

const KEY = 'equitylens_watchlist'
const MAX = 20

function load() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || '[]')
    return Array.isArray(v) ? v.filter((t) => typeof t === 'string').slice(0, MAX) : []
  } catch {
    return [] // storage unavailable (private mode, blocked): the list just won't persist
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
