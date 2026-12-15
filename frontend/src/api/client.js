import axios from 'axios'

// In production (Vercel), VITE_API_URL points to the Railway backend.
// In development, requests go through the Vite proxy at /api.
const baseURL = import.meta.env.VITE_API_URL
  ? `${import.meta.env.VITE_API_URL}/api`
  : '/api'

// Long timeout: on a free server, scoring and training are slow and queue behind each other.
const api = axios.create({ baseURL, timeout: 180000 })

// A free server sleeps when idle and takes about a minute to wake. "Waking" means a request has
// waited a few seconds and nothing has been heard from the server recently.
const SLOW_AFTER = 4000
const SLEEPS_AFTER = 15 * 60 * 1000
let pending = 0
let heardAt = 0
let timer = null
let waking = false
const listeners = new Set()

function setWaking(value) {
  if (waking === value) return
  waking = value
  listeners.forEach((f) => f())
}

function settle(heard) {
  pending -= 1
  if (heard) heardAt = Date.now()
  if (heard || pending === 0) {
    clearTimeout(timer)
    timer = null
    setWaking(false)
  }
}

api.interceptors.request.use((config) => {
  pending += 1
  if (!timer && (!heardAt || Date.now() - heardAt > SLEEPS_AFTER)) {
    timer = setTimeout(() => setWaking(true), SLOW_AFTER)
  }
  return config
})
api.interceptors.response.use(
  (res) => { settle(true); return res },
  (err) => { settle(Boolean(err.response)); return Promise.reject(err) },
)

export const subscribeWaking = (f) => {
  listeners.add(f)
  return () => listeners.delete(f)
}
export const isWaking = () => waking

export const fetchStock = (ticker, period = '3mo') => api.get(`/stock/${encodeURIComponent(ticker)}`, { params: { period } })
export const fetchSentiment = (ticker) => api.get(`/sentiment/${encodeURIComponent(ticker)}`)
export const fetchPrediction = (ticker) => api.get(`/predict/${encodeURIComponent(ticker)}`)

export const fetchModelSummary = () => api.get('/model-summary')

// A message a person can act on, whatever went wrong.
export function errorMessage(err) {
  const detail = err?.response?.data?.detail
  if (typeof detail === 'string') return detail
  if (err?.code === 'ECONNABORTED') return 'The server took too long to answer. Try again.'
  if (err && !err.response) return 'Could not reach the server. Check your connection and try again.'
  return `The server returned an error (${err?.response?.status ?? 'unknown'}). Try again in a minute.`
}
