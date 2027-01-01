import { describe, expect, it } from 'vitest'
import { buildCalendarTicks } from '../chartUtils'

const DAY_MS = 24 * 60 * 60 * 1000

describe('buildCalendarTicks', () => {
  it.each([14, 66, 400])('gives every tick its own label over %i days across a new year', (days) => {
    const start = new Date(2026, 11, 29).getTime()
    const labels = buildCalendarTicks(start, start + days * DAY_MS).map((t) => t.shortLabel)
    expect(new Set(labels).size).toBe(labels.length)
  })

  it('writes day before month, as the pace chart does', () => {
    const start = new Date(2026, 11, 29).getTime()
    expect(buildCalendarTicks(start, start + 66 * DAY_MS)[0].shortLabel).toBe('29 Dec')
  })
})
