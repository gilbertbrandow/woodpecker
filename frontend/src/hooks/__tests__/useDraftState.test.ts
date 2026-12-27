import { describe, it, expect } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { useDraftState } from '../useDraftState'

describe('useDraftState', () => {
  it('derives the draft from the source', () => {
    const { result } = renderHook(() => useDraftState(5, (n) => `${n}s`))
    expect(result.current[0]).toBe('5s')
  })

  it('keeps an edited draft while the source is unchanged', () => {
    const { result, rerender } = renderHook(({ source }) => useDraftState(source, (n) => `${n}s`), { initialProps: { source: 5 } })
    act(() => { result.current[1]('typing') })
    rerender({ source: 5 })
    expect(result.current[0]).toBe('typing')
  })

  it('resets the draft when the source changes', () => {
    const { result, rerender } = renderHook(({ source }) => useDraftState(source, (n) => `${n}s`), { initialProps: { source: 5 } })
    act(() => { result.current[1]('typing') })
    rerender({ source: 7 })
    expect(result.current[0]).toBe('7s')
  })
})
