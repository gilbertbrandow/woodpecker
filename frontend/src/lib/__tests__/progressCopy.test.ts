import { describe, expect, it } from 'vitest'
import { PROGRESS_TITLE, RESOLVED_AGAINST_SCHEDULE, resolvedOf, runName, runOfTotal, trainingName } from '../progressCopy'

describe('runName', () => {
  it('numbers runs from one', () => {
    expect(runName(0)).toBe('Run 1')
    expect(runName(4)).toBe('Run 5')
  })

  it('adds the total when asked', () => {
    expect(runOfTotal(1, 5)).toBe('Run 2 of 5')
  })
})

describe('resolvedOf', () => {
  it('counts resolved puzzles against the total', () => {
    expect(resolvedOf(3, 100)).toBe('3 / 100 puzzles resolved')
  })

  it('groups large counts', () => {
    expect(resolvedOf(1905, 2000)).toMatch(/^1\s905 \/ 2\s000 puzzles resolved$/)
  })
})

describe('fixed progress words', () => {
  it('names progress and the schedule chart', () => {
    expect(PROGRESS_TITLE).toBe('Progress')
    expect(RESOLVED_AGAINST_SCHEDULE).toBe('Puzzles resolved against the schedule')
  })

  it('names a training after its schedule', () => {
    expect(trainingName({ schedule: { name: 'Woodpecker 7' } })).toBe('Woodpecker 7')
  })
})
