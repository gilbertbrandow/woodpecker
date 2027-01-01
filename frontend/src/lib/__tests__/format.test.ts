import { describe, expect, it } from 'vitest'
import { formatClock, formatClockMs, formatDecimal, formatIsoDay, formatPercent, formatSignedClockMs, formatSignedDecimal, formatSignedPercent, formatTimer, puzzleTally } from '../format'

describe('formatPercent', () => {
  it('puts the sign right after the number', () => {
    expect(formatPercent(66.66)).toBe('66.7%')
  })

  it('drops a trailing zero so whole goals read 50%', () => {
    expect(formatPercent(50)).toBe('50%')
  })

  it('rounds to the digits asked for', () => {
    expect(formatPercent(12.345, 0)).toBe('12%')
  })

  it('marks gains with a plus', () => {
    expect(formatSignedPercent(2.5)).toBe('+2.5%')
    expect(formatSignedPercent(-2.5)).toBe('-2.5%')
  })
})

describe('formatDecimal', () => {
  it('rounds without trailing zeros', () => {
    expect(formatDecimal(1497.4, 0)).toBe('1497')
    expect(formatDecimal(2.46, 1)).toBe('2.5')
  })

  it('signs gains and losses', () => {
    expect(formatSignedDecimal(0.5, 2)).toBe('+0.5')
    expect(formatSignedDecimal(-1.25, 2)).toBe('-1.25')
  })
})

describe('formatClock', () => {
  it('shows minutes without a leading zero', () => {
    expect(formatClock(45)).toBe('0:45')
    expect(formatClock(65)).toBe('1:05')
    expect(formatClock(120)).toBe('2:00')
  })

  it('reads milliseconds the same way', () => {
    expect(formatClockMs(26_000)).toBe('0:26')
  })

  it('signs a difference', () => {
    expect(formatSignedClockMs(-5_000)).toBe('-0:05')
    expect(formatSignedClockMs(65_000)).toBe('+1:05')
  })
})

describe('formatTimer', () => {
  it('uses the same clock with tenths', () => {
    expect(formatTimer(263)).toBe('0:26.3')
    expect(formatTimer(263, false)).toBe('0:26')
  })
})

describe('formatIsoDay', () => {
  it('pads month and day', () => {
    expect(formatIsoDay(new Date(2027, 0, 5))).toBe('2027-01-05')
  })
})

describe('puzzleTally', () => {
  it('shows only the held count when the subset is full', () => {
    expect(puzzleTally(200, 200)).toEqual({ held: '200', target: null })
  })

  it('adds the target when the subset holds fewer puzzles', () => {
    expect(puzzleTally(193, 200)).toEqual({ held: '193', target: '/ 200' })
  })

  it('groups large counts', () => {
    const tally = puzzleTally(1905, 2000)
    expect(tally.held).toMatch(/^1\s905$/)
    expect(tally.target).toMatch(/^\/ 2\s000$/)
  })
})

describe('signed values that round to zero', () => {
  it('drop the sign', () => {
    expect(formatSignedPercent(0.04)).toBe('0%')
    expect(formatSignedPercent(-0.04)).toBe('0%')
    expect(formatSignedClockMs(-300)).toBe('0:00')
    expect(formatSignedClockMs(400)).toBe('0:00')
    expect(formatSignedDecimal(-0.01)).toBe('0')
  })

  it('keep the sign once they round away from zero', () => {
    expect(formatSignedPercent(-0.06)).toBe('-0.1%')
    expect(formatSignedClockMs(-1500)).toBe('-0:02')
  })
})

describe('negative times', () => {
  it('round the same way as positive ones', () => {
    expect(formatSignedClockMs(1500)).toBe('+0:02')
    expect(formatSignedClockMs(-1500)).toBe('-0:02')
    expect(formatSignedClockMs(-1499)).toBe('-0:01')
    expect(formatSignedClockMs(1499)).toBe('+0:01')
  })

  it('never show a negative clock', () => {
    expect(formatClock(-5)).toBe('0:00')
  })
})
