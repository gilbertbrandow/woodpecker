import { describe, expect, it } from 'vitest'
import { paceShade, runPaces, schedulePlan } from '../schedulePlan'

const DAY = 24
const start = new Date(2027, 0, 1, 15, 30)

describe('schedulePlan', () => {
  it('starts on the start date and spreads each run over its days, leaving breaks empty', () => {
    const days = schedulePlan([{ target_hours: 4 * DAY, break_after_hours: 2 * DAY }, { target_hours: 2 * DAY, break_after_hours: 0 }], 100, start)

    expect(days[0]?.date).toEqual(new Date(2027, 0, 1))
    expect(days.at(-1)?.date).toEqual(new Date(2027, 0, 8))
    expect(days.map((d) => Math.round(d.puzzles))).toEqual([25, 25, 25, 25, 0, 0, 50, 50])
    expect(days.filter((d) => d.runStart).map((d) => d.date.getDate())).toEqual([1, 7])
  })

  it('splits runs measured in hours across the days they touch', () => {
    const days = schedulePlan([{ target_hours: 36, break_after_hours: 12 }, { target_hours: 12, break_after_hours: 0 }], 60, start)

    expect(days.map((d) => Math.round(d.puzzles))).toEqual([40, 20, 60])
    expect(days.map((d) => d.runIndexes)).toEqual([[0], [0], [1]])
  })

  it('has no days without runs', () => {
    expect(schedulePlan([], 100, start)).toEqual([])
  })
})

describe('runPaces', () => {
  it('is the puzzles a day each run asks for', () => {
    expect(runPaces([{ target_hours: 4 * DAY, break_after_hours: 0 }, { target_hours: 12, break_after_hours: 0 }], 100)).toEqual([25, 200])
  })
})

describe('paceShade', () => {
  it('spreads the distinct paces evenly from the first shade to the last', () => {
    const paces = [4, 7, 14, 33, 100]
    expect(paces.map((p) => paceShade(p, paces, 7))).toEqual([0, 2, 3, 5, 6])
  })

  it('gives runs with the same pace the same shade', () => {
    const paces = [10, 10, 50]
    expect(paces.map((p) => paceShade(p, paces, 7))).toEqual([0, 0, 6])
  })

  it('uses the middle shade when every run has the same pace', () => {
    expect(paceShade(20, [20, 20], 7)).toBe(3)
  })
})
