import axios from 'axios'

// In production (Vercel), VITE_API_URL points to the Railway backend.
// In development, requests go through the Vite proxy at /api.
const baseURL = import.meta.env.VITE_API_URL
  ? `${import.meta.env.VITE_API_URL}/api`
  : '/api'

// Generous timeout: the first prediction for a ticker trains a model and requests can queue.
const api = axios.create({ baseURL, timeout: 90000 })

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
