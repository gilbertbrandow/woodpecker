import { useState, useEffect, useCallback, useEffectEvent } from 'react'
import type React from 'react'
import { useDebounce } from './useDebounce'
import { ignoreHandledError } from '../lib/noop'

interface Options<T extends { id: number }> {
  value: T[]
  onChange: (items: T[]) => void
  fetchResults: (query: string) => Promise<T[]>
  fetchSuggestions?: () => Promise<T[]>
  minQueryLength?: number
}

export function useEntitySearch<T extends { id: number }>({
  value,
  onChange,
  fetchResults,
  fetchSuggestions,
  minQueryLength = 2,
}: Options<T>) {
  const [query, setQuery] = useState('')
  const [resolved, setResolved] = useState<{ query: string; items: T[] } | null>(null)
  const [suggestions, setSuggestions] = useState<T[]>([])
  const debouncedQuery = useDebounce(query, 300)

  const runFetchResults = useEffectEvent(fetchResults)
  const hasSuggestions = fetchSuggestions !== undefined
  const runFetchSuggestions = useEffectEvent(() => fetchSuggestions?.() ?? Promise.resolve([]))

  useEffect(() => {
    if (!hasSuggestions) return
    let cancelled = false
    runFetchSuggestions()
      .then((r) => { if (!cancelled) setSuggestions(r) })
      .catch(ignoreHandledError)
    return () => { cancelled = true }
  }, [hasSuggestions])

  useEffect(() => {
    if (debouncedQuery.length < minQueryLength) return
    let cancelled = false
    runFetchResults(debouncedQuery)
      .then((items) => { if (!cancelled) setResolved({ query: debouncedQuery, items }) })
      .catch(() => { if (!cancelled) setResolved((prev) => ({ query: debouncedQuery, items: prev?.items ?? [] })) })
    return () => { cancelled = true }
  }, [debouncedQuery, minQueryLength])

  const isSearching = debouncedQuery.length >= minQueryLength
  const searching = isSearching && resolved?.query !== debouncedQuery
  const results = isSearching && resolved ? resolved.items : []

  const toggle = useCallback(
    (item: T) => {
      const already = value.some((v) => v.id === item.id)
      onChange(already ? value.filter((v) => v.id !== item.id) : [...value, item])
    },
    [value, onChange],
  )

  const remove = useCallback(
    (id: number, e: React.MouseEvent) => {
      e.stopPropagation()
      onChange(value.filter((v) => v.id !== id))
    },
    [value, onChange],
  )

  return { query, setQuery, results, searching, suggestions, isSearching, toggle, remove }
}
