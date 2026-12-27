import { describe, it, expect } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import { useChartsReady } from '../useChartsReady'

describe('useChartsReady', () => {
  it('is false on the first render', () => {
    const { result } = renderHook(() => useChartsReady())
    expect(result.current).toBe(false)
  })

  it('becomes true after the first frame', async () => {
    const { result } = renderHook(() => useChartsReady())
    await waitFor(() => { expect(result.current).toBe(true) })
  })
})
