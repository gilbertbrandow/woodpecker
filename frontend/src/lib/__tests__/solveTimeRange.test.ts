import { describe, expect, it } from 'vitest'
import { solveTimeRange } from '../solveTimeRange'

describe('solveTimeRange', () => {
  it('keeps a minimum below the maximum', () => {
    expect(solveTimeRange([30, 90])).toEqual({ min: 30, max: 90 })
  })

  it('treats a zero maximum as no target at all', () => {
    expect(solveTimeRange([30, 0])).toEqual({ min: null, max: null })
  })

  it('drops a zero or missing minimum', () => {
    expect(solveTimeRange([0, 90])).toEqual({ min: null, max: 90 })
    expect(solveTimeRange([undefined, 90])).toEqual({ min: null, max: 90 })
  })

  it('drops a minimum that reaches the maximum', () => {
    expect(solveTimeRange([90, 90])).toEqual({ min: null, max: 90 })
    expect(solveTimeRange([120, 90])).toEqual({ min: null, max: 90 })
  })

  it('treats a missing maximum as no target', () => {
    expect(solveTimeRange([30, undefined])).toEqual({ min: null, max: null })
  })
})
