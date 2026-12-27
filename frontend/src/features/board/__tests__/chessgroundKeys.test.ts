import { describe, it, expect } from 'vitest'
import { isBoardKey, toBoardKeys, toDests } from '../chessgroundKeys'

describe('isBoardKey', () => {
  it('accepts every square on the board', () => {
    expect(isBoardKey('a1')).toBe(true)
    expect(isBoardKey('h8')).toBe(true)
    expect(isBoardKey('e4')).toBe(true)
  })

  it('rejects anything that is not a single square', () => {
    expect(isBoardKey('')).toBe(false)
    expect(isBoardKey('i1')).toBe(false)
    expect(isBoardKey('a9')).toBe(false)
    expect(isBoardKey('a0')).toBe(false)
    expect(isBoardKey('E4')).toBe(false)
    expect(isBoardKey('e4e5')).toBe(false)
  })
})

describe('toBoardKeys', () => {
  it('keeps squares in order and drops invalid ones', () => {
    expect(toBoardKeys(['e2', 'x9', 'e4'])).toEqual(['e2', 'e4'])
  })
})

describe('toDests', () => {
  it('converts every origin and its targets', () => {
    const dests = toDests(new Map([['g1', ['f3', 'h3']], ['e2', ['e3', 'e4']]]))
    expect([...dests]).toEqual([['g1', ['f3', 'h3']], ['e2', ['e3', 'e4']]])
  })

  it('drops invalid origins and invalid targets', () => {
    const dests = toDests(new Map([['z9', ['e4']], ['e2', ['e4', 'e9']]]))
    expect([...dests]).toEqual([['e2', ['e4']]])
  })

  it('returns an empty map for no moves', () => {
    expect(toDests(new Map()).size).toBe(0)
  })
})
