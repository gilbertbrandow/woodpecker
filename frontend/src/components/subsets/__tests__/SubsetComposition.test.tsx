import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { TooltipProvider } from '../../ui/tooltip'
import { RatingRangeText, describePuzzleTypeMix, formatRatingRange } from '../SubsetComposition'

describe('SubsetComposition', () => {
  it('describes the puzzle type mix in order', () => {
    expect(
      describePuzzleTypeMix([
        { source: 'DECOY', percent: 60 },
        { source: 'LICHESS_TACTIC', percent: 40 },
      ]),
    ).toBe('Decoy 60%, Tactical 40%')
  })

  it('collapses equal rating bounds and handles a missing range', () => {
    expect(formatRatingRange(null)).toBeNull()
    expect(formatRatingRange(undefined)).toBeNull()
    expect(formatRatingRange({ min: 1900, max: 1900 })).toBe('1900')
  })

  it('renders rating with or without the label', () => {
    const { rerender } = render(
      <TooltipProvider>
        <RatingRangeText range={{ min: 1500, max: 1800 }} />
      </TooltipProvider>,
    )
    expect(screen.getByText('Rating')).toBeInTheDocument()
    rerender(
      <TooltipProvider>
        <RatingRangeText range={{ min: 1500, max: 1800 }} showLabel={false} />
      </TooltipProvider>,
    )
    expect(screen.queryByText('Rating')).not.toBeInTheDocument()
    expect(screen.getByText('1500–1800')).toBeInTheDocument()
  })
})
