import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { TooltipProvider } from '../../ui/tooltip'
import { SubsetPickerItem, formatSubsetDate, type SubsetPickerOption } from '../SubsetPickerItem'

const owner = { id: 1, displayName: 'Brandows', avatarUrl: null, isPresent: false, countryCode: null }

const locked: SubsetPickerOption = {
  id: 7,
  name: 'Réti Opening',
  status: 'locked',
  ownedBy: owner,
  createdAt: '2026-09-01T10:00:00+00:00',
  lockedAt: '2026-09-06T10:00:00+00:00',
  hasTrained: true,
  puzzleTypeMix: [
    { source: 'LICHESS_TACTIC', percent: 70 },
    { source: 'SCRAPED_POSITIONAL', percent: 30 },
  ],
  ratingRange: { min: 1650, max: 2100 },
}

function renderItem(subset: SubsetPickerOption): void {
  render(
    <TooltipProvider>
      <SubsetPickerItem subset={subset} />
    </TooltipProvider>,
  )
}

describe('SubsetPickerItem', () => {
  it('shows name, status, trained icon, puzzle types, rating and date', () => {
    renderItem(locked)
    expect(screen.getByText('Réti Opening')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'Locked' })).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'Trained by me' })).toBeInTheDocument()
    expect(screen.getByLabelText('Puzzle types: Tactical 70%, Positional 30%')).toBeInTheDocument()
    expect(screen.getByText('1650–2100')).toBeInTheDocument()
    expect(screen.getByText('Locked Sep 6, 2026')).toBeInTheDocument()
  })

  it('shows only the name line for an empty draft', () => {
    renderItem({
      ...locked,
      status: 'draft',
      lockedAt: null,
      hasTrained: false,
      puzzleTypeMix: [],
      ratingRange: null,
    })
    expect(screen.getByRole('img', { name: 'Draft' })).toBeInTheDocument()
    expect(screen.queryByRole('img', { name: 'Trained by me' })).not.toBeInTheDocument()
    expect(screen.queryByLabelText(/Puzzle types/)).not.toBeInTheDocument()
    expect(screen.queryByText(/Created/)).not.toBeInTheDocument()
  })

  it('uses the created date when the subset is not locked', () => {
    expect(formatSubsetDate({ createdAt: '2026-09-01T10:00:00+00:00', lockedAt: null })).toBe('Created Sep 1, 2026')
  })
})
