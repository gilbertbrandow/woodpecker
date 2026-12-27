import { useEffect, useEffectEvent, useState } from 'react'

interface QueryResults<T> {
  results: T[]
  searching: boolean
  isSearching: boolean
}

export function useQueryResults<T>(
  query: string,
  fetchResults: (query: string) => Promise<T[]>,
  minQueryLength = 2,
): QueryResults<T> {
  const [resolved, setResolved] = useState<{ query: string; items: T[] } | null>(null)
  const runFetchResults = useEffectEvent(fetchResults)

  useEffect(() => {
    if (query.length < minQueryLength) return
    let cancelled = false
    runFetchResults(query)
      .then((items) => { if (!cancelled) setResolved({ query, items }) })
      .catch(() => { if (!cancelled) setResolved({ query, items: [] }) })
    return () => { cancelled = true }
  }, [query, minQueryLength])

  const isSearching = query.length >= minQueryLength
  return {
    results: isSearching && resolved ? resolved.items : [],
    searching: isSearching && resolved?.query !== query,
    isSearching,
  }
}
