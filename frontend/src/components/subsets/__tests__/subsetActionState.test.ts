import { describe, it, expect } from 'vitest'
import { MIN_LOCK_PUZZLES, primaryAction, statusHint } from '../subsetActionState'

const base = {
  locked: false,
  isOwn: true,
  isDirty: false,
  total: 0,
  target: 20,
  poolExhausted: false,
}

describe('primaryAction', () => {
  it('offers Create schedule once locked, even for other owners', () => {
    expect(primaryAction({ ...base, locked: true, isOwn: false })).toBe('schedule')
  })

  it('offers nothing on an unlocked subset owned by someone else', () => {
    expect(primaryAction({ ...base, isOwn: false })).toBeNull()
  })

  it('puts Save first while there are unsaved changes', () => {
    expect(primaryAction({ ...base, isDirty: true, total: 20 })).toBe('save')
  })

  it('offers Fill below the target', () => {
    expect(primaryAction({ ...base, total: 0 })).toBe('fill')
    expect(primaryAction({ ...base, total: 19 })).toBe('fill')
  })

  it('offers Lock in once the target is reached', () => {
    expect(primaryAction({ ...base, total: 20 })).toBe('lock')
  })

  it('offers Lock in when the pool is exhausted below the target', () => {
    expect(primaryAction({ ...base, total: 12, poolExhausted: true })).toBe('lock')
  })

  it('offers nothing when the pool is exhausted below the lock minimum', () => {
    expect(primaryAction({ ...base, total: MIN_LOCK_PUZZLES - 1, poolExhausted: true })).toBeNull()
  })
})

describe('statusHint', () => {
  it('describes each state', () => {
    expect(statusHint({ ...base, locked: true, total: 20 })).toBe('ready to use in a schedule.')
    expect(statusHint({ ...base, isDirty: true, total: 20 })).toBe('unsaved changes, save before filling.')
    expect(statusHint({ ...base, total: 0 })).toBe('fill to sample puzzles from your configuration.')
    expect(statusHint({ ...base, total: 12, poolExhausted: true })).toBe(
      'no more eligible puzzles. Lock in, or loosen the configuration.',
    )
    expect(statusHint({ ...base, total: 12 })).toBe('fill to top up to your target.')
    expect(statusHint({ ...base, total: 20 })).toBe('lock in to use this subset in a schedule.')
  })
})
