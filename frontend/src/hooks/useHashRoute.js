import { useState, useEffect, useCallback } from 'react'

// A tiny hash router: four pages don't justify a routing library.
const PAGES = ['home', 'research', 'compare']
const read = () => {
  const page = window.location.hash.replace(/^#\/?/, '')
  return PAGES.includes(page) ? page : 'landing'
}

export function useHashRoute() {
  const [page, setPage] = useState(read)

  useEffect(() => {
    const onChange = () => {
      setPage(read())
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', onChange)
    return () => window.removeEventListener('hashchange', onChange)
  }, [])

  const go = useCallback((next) => {
    window.location.hash = next === 'landing' ? '' : next
  }, [])

  return [page, go]
}
