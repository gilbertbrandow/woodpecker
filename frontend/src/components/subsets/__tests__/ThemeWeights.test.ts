import { describe, it, expect } from 'vitest'
import {
  summarizeThemeWeights,
  isExcludedWeight,
  isRequiredWeight,
  THEME_WEIGHT_EXCLUDED,
  THEME_WEIGHT_REQUIRED,
} from '../ThemeWeights'

describe('theme weight endpoints', () => {
  it('treats only the slider endpoints as strict', () => {
    expect(isExcludedWeight(THEME_WEIGHT_EXCLUDED)).toBe(true)
    expect(isRequiredWeight(THEME_WEIGHT_REQUIRED)).toBe(true)
    expect(isExcludedWeight(0.05)).toBe(false)
    expect(isRequiredWeight(3.95)).toBe(false)
  })
})

describe('summarizeThemeWeights', () => {
  it('reports all equal when nothing is adjusted', () => {
    expect(summarizeThemeWeights({})).toBe('All equal')
  })

  it('separates required, excluded and soft adjustments', () => {
    expect(
      summarizeThemeWeights({ fork: 4, pin: 4, skewer: 0, mateIn1: 2.5 }),
    ).toBe('2 required · 1 excluded · 1 adjusted')
  })

  it('omits categories with no themes', () => {
    expect(summarizeThemeWeights({ fork: 4 })).toBe('1 required')
  })
})
