import { useState, useCallback, useRef } from 'react'
import { fetchStock, fetchSentiment, fetchPrediction, errorMessage } from '../api/client'

const blank = () => ({
  data: { stock: null, sentiment: null, prediction: null },
  errors: { stock: null, sentiment: null, prediction: null },
  loading: { stock: true, sentiment: true, prediction: true },
})

// Loads price, sentiment and model results for up to 3 tickers. Each piece fails independently.
export function useCompare() {
  const [results, setResults] = useState({})
  const [tickers, setTickers] = useState([])

  const generation = useRef(0)

  const run = useCallback((list) => {
    const gen = ++generation.current
    const ts = [...new Set(list.map((t) => t.trim().toUpperCase()).filter(Boolean))].slice(0, 3)
    setTickers(ts)
    setResults(Object.fromEntries(ts.map((t) => [t, blank()])))

    const patch = (t, key, field, value) =>
      gen === generation.current && setResults((prev) => (prev[t] ? { ...prev, [t]: { ...prev[t], [field]: { ...prev[t][field], [key]: value } } } : prev))

    ts.forEach((t) => {
      const handle = (key, promise) =>
        promise
          .then((res) => patch(t, key, 'data', res.data))
          .catch((err) => patch(t, key, 'errors', errorMessage(err)))
          .finally(() => patch(t, key, 'loading', false))
      handle('stock', fetchStock(t, '3mo'))
      handle('sentiment', fetchSentiment(t))
      handle('prediction', fetchPrediction(t))
    })
  }, [])

  return { tickers, results, run }
}
