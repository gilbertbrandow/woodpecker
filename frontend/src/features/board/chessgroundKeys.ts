import type { Dests, Key } from '@lichess-org/chessground/types'

const SQUARE_PATTERN = /^[a-h][1-8]$/

export function isBoardKey(square: string): square is Key {
  return SQUARE_PATTERN.test(square)
}

export function toBoardKeys(squares: readonly string[]): Key[] {
  return squares.filter(isBoardKey)
}

export function toDests(dests: ReadonlyMap<string, readonly string[]>): Dests {
  const result: Dests = new Map()
  for (const [orig, targets] of dests) {
    if (isBoardKey(orig)) result.set(orig, toBoardKeys(targets))
  }
  return result
}
