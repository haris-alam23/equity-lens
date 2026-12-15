import { useState, useCallback, useRef } from 'react'
import { fetchStock, fetchSentiment, fetchPrediction, errorMessage } from '../api/client'

const fetchers = {
  stock: (t) => fetchStock(t, '3mo'),
  sentiment: fetchSentiment,
  prediction: fetchPrediction,
}
const each = (value) => ({ stock: value, sentiment: value, prediction: value })

export function useStockData() {
  const [data, setData] = useState(each(null))
  const [loading, setLoading] = useState(each(false))
  const [errors, setErrors] = useState(each(null))
  const [activeTicker, setActiveTicker] = useState(null)
  // Bumped on every search, so a slow response for an earlier ticker can't overwrite a newer one.
  const generation = useRef(0)

  const load = useCallback((key, ticker, gen) => {
    setLoading((p) => ({ ...p, [key]: true }))
    setErrors((p) => ({ ...p, [key]: null }))
    const current = () => gen === generation.current
    return fetchers[key](ticker)
      .then((res) => current() && setData((p) => ({ ...p, [key]: res.data })))
      .catch((err) => current() && setErrors((p) => ({ ...p, [key]: errorMessage(err) })))
      .finally(() => current() && setLoading((p) => ({ ...p, [key]: false })))
  }, [])

  // score: false leaves the news unscored until asked, for the stock a page opens on by itself.
  const search = useCallback((ticker, { score = true } = {}) => {
    const t = ticker.trim().toUpperCase()
    if (!t) return
    const gen = ++generation.current
    setActiveTicker(t)
    setData(each(null))
    setLoading(each(false))
    setErrors(each(null))
    Object.keys(fetchers).filter((key) => score || key !== 'sentiment').forEach((key) => load(key, t, gen))
  }, [load])

  const retry = useCallback((key) => {
    if (activeTicker) load(key, activeTicker, generation.current)
  }, [activeTicker, load])

  const isAnyLoading = Object.values(loading).some(Boolean)
  const hasResults = Object.values(data).some(Boolean) || Object.values(errors).some(Boolean)

  return { data, loading, errors, activeTicker, isAnyLoading, hasResults, search, retry }
}
