import { describe, it, expect, vi } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import { useQueryResults } from '../useQueryResults'

describe('useQueryResults', () => {
  it('does not search below the minimum query length', () => {
    const fetchResults = vi.fn(() => Promise.resolve(['a']))
    const { result } = renderHook(() => useQueryResults('a', fetchResults))
    expect(fetchResults).not.toHaveBeenCalled()
    expect(result.current).toEqual({ results: [], searching: false, isSearching: false })
  })

  it('is searching until the results for the current query arrive', async () => {
    const fetchResults = vi.fn((query: string) => Promise.resolve([`${query}-1`]))
    const { result } = renderHook(() => useQueryResults('fork', fetchResults))
    expect(result.current.searching).toBe(true)
    await waitFor(() => { expect(result.current.searching).toBe(false) })
    expect(result.current.results).toEqual(['fork-1'])
  })

  it('settles with no results when the fetch fails', async () => {
    const fetchResults = vi.fn(() => Promise.reject(new Error('offline')))
    const { result } = renderHook(() => useQueryResults('fork', fetchResults))
    await waitFor(() => { expect(result.current.searching).toBe(false) })
    expect(result.current.results).toEqual([])
  })
})
