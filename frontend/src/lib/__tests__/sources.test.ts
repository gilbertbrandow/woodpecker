import { describe, expect, it } from 'vitest'
import { SOURCE_ORDER, sortBySourceOrder } from '../sources'

describe('source order', () => {
  it('lists tactical, positional, then decoy', () => {
    expect(SOURCE_ORDER).toEqual(['LICHESS_TACTIC', 'SCRAPED_POSITIONAL', 'DECOY'])
  })

  it('sorts items by source regardless of input order', () => {
    const items = [
      { source: 'DECOY' as const, percent: 60 },
      { source: 'LICHESS_TACTIC' as const, percent: 10 },
      { source: 'SCRAPED_POSITIONAL' as const, percent: 30 },
    ]
    expect(sortBySourceOrder(items, (item) => item.source).map((item) => item.source)).toEqual([
      'LICHESS_TACTIC',
      'SCRAPED_POSITIONAL',
      'DECOY',
    ])
  })
})
