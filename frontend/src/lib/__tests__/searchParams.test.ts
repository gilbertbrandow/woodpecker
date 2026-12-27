import { describe, expect, it } from 'vitest'
import { searchInt } from '../searchParams'

describe('searchInt', () => {
  it('accepts integers as numbers or strings', () => {
    expect(searchInt(7)).toBe(7)
    expect(searchInt('7')).toBe(7)
    expect(searchInt('-3')).toBe(-3)
  })

  it('rejects non-integer numbers', () => {
    expect(searchInt(1.5)).toBeNull()
    expect(searchInt(Number.NaN)).toBeNull()
  })

  it('rejects empty, non-numeric and non-string values', () => {
    expect(searchInt('')).toBeNull()
    expect(searchInt('abc')).toBeNull()
    expect(searchInt(undefined)).toBeNull()
    expect(searchInt(null)).toBeNull()
    expect(searchInt([1])).toBeNull()
  })

  it('reads the leading integer of a string', () => {
    expect(searchInt('12abc')).toBe(12)
  })
})
