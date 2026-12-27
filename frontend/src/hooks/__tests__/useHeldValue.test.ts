import { describe, it, expect } from 'vitest'
import { renderHook } from '@testing-library/react'
import { useHeldValue } from '../useHeldValue'

interface HeldProps {
  value: string | null
  key: number
}

function heldProps(value: string | null, key = 0): HeldProps {
  return { value, key }
}

describe('useHeldValue', () => {
  it('returns the current value when it is not null', () => {
    const { result, rerender } = renderHook(({ value }: HeldProps) => useHeldValue(value), { initialProps: heldProps('a') })
    expect(result.current).toBe('a')
    rerender(heldProps('b'))
    expect(result.current).toBe('b')
  })

  it('keeps the last non-null value while the input is null', () => {
    const { result, rerender } = renderHook(({ value }: HeldProps) => useHeldValue(value), { initialProps: heldProps('a') })
    rerender(heldProps(null))
    expect(result.current).toBe('a')
    rerender(heldProps(null))
    expect(result.current).toBe('a')
  })

  it('starts empty when the input starts null', () => {
    const { result } = renderHook(() => useHeldValue<string>(null))
    expect(result.current).toBeNull()
  })

  it('drops the held value when the reset key changes', () => {
    const { result, rerender } = renderHook(
      ({ value, key }: HeldProps) => useHeldValue(value, key),
      { initialProps: heldProps('a', 1) },
    )
    rerender(heldProps(null, 1))
    expect(result.current).toBe('a')
    rerender(heldProps(null, 2))
    expect(result.current).toBeNull()
    rerender(heldProps(null, 2))
    expect(result.current).toBeNull()
  })

  it('holds a new value seen under a new reset key', () => {
    const { result, rerender } = renderHook(
      ({ value, key }: HeldProps) => useHeldValue(value, key),
      { initialProps: heldProps('a', 1) },
    )
    rerender(heldProps('b', 2))
    rerender(heldProps(null, 2))
    expect(result.current).toBe('b')
  })
})
