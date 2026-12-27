import { describe, it, expect } from 'vitest'
import { selectionSummary } from '../selectionSummary'

const nameOf = (item: { name: string }): string => item.name

describe('selectionSummary', () => {
  it('is null when nothing is selected', () => {
    expect(selectionSummary([], nameOf, 'subsets')).toBeNull()
  })

  it('names the single selected item', () => {
    expect(selectionSummary([{ name: 'Forks' }], nameOf, 'subsets')).toBe('Forks')
  })

  it('counts several selected items', () => {
    expect(selectionSummary([{ name: 'A' }, { name: 'B' }], nameOf, 'subsets')).toBe('2 subsets')
  })
})
