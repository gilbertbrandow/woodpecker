import { useState } from 'react'

interface Held<T> {
  resetKey: unknown
  value: T | null
}

export function useHeldValue<T>(value: T | null, resetKey: unknown = null): T | null {
  const [held, setHeld] = useState<Held<T>>({ resetKey, value })
  const keyChanged = !Object.is(held.resetKey, resetKey)
  if (value !== null && (keyChanged || !Object.is(held.value, value))) {
    setHeld({ resetKey, value })
  } else if (value === null && keyChanged) {
    setHeld({ resetKey, value: null })
  }
  if (value !== null) return value
  return keyChanged ? null : held.value
}
