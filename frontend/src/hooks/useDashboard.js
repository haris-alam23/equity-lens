import { useEffect, useSyncExternalStore, useCallback } from 'react'
import { fetchStock, fetchSentiment, errorMessage } from '../api/client'

// Kept outside React so moving between pages doesn't refetch everything.
const store = new Map() // ticker -> { price, news }, each { data, error, loading, at }
const listeners = new Set()
let version = 0
const TTL = { price: 5 * 60 * 1000, news: 10 * 60 * 1000 }

function patch(ticker, kind, value) {
  const entry = store.get(ticker) || {}
  store.set(ticker, { ...entry, [kind]: { ...entry[kind], ...value } })
  version++
  listeners.forEach((f) => f())
}

async function run(ticker, kind, request) {
  try {
    const res = await request(ticker)
    patch(ticker, kind, { data: res.data, error: null, loading: false, at: Date.now() })
  } catch (err) {
    patch(ticker, kind, { error: errorMessage(err), loading: false, at: Date.now() })
  }
}

// Scoring headlines is the heavy part on the server, so ask for one stock at a time.
let newsQueue = Promise.resolve()

function load(ticker, kind, force = false) {
  const cur = store.get(ticker)?.[kind]
  if (cur?.loading) return
  if (!force && cur && !cur.error && Date.now() - cur.at < TTL[kind]) return
  patch(ticker, kind, { loading: true, error: null })
  if (kind === 'price') run(ticker, kind, (t) => fetchStock(t, '3mo'))
  else newsQueue = newsQueue.then(() => run(ticker, kind, fetchSentiment))
}

const subscribe = (f) => {
  listeners.add(f)
  return () => listeners.delete(f)
}

export function useDashboard(tickers) {
  useSyncExternalStore(subscribe, () => version)
  const key = tickers.join(',')

  useEffect(() => {
    for (const t of tickers) {
      load(t, 'price')
      load(t, 'news')
    }
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps

  const retry = useCallback((t, kind) => load(t, kind, true), [])
  return { entry: (t) => store.get(t) || {}, retry }
}
