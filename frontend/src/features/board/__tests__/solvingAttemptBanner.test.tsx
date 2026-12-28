import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { solvingAttemptBanner } from '../solvingAttemptBanner'

function view(attemptType: 'scored' | 'practice', currentTryNumber: number, maxTriesPerItem: number): Parameters<typeof solvingAttemptBanner>[0] {
  return { attempt: { attemptType }, runTrainingItem: { currentTryNumber, maxTriesPerItem } }
}

describe('solvingAttemptBanner', () => {
  it('shows nothing for a scored attempt on a one-try puzzle', () => {
    expect(solvingAttemptBanner(view('scored', 1, 1), false)).toBeNull()
  })

  it('shows the try count for a scored attempt when a puzzle allows several tries', () => {
    const banner = solvingAttemptBanner(view('scored', 2, 3), true)
    if (banner === null) throw new Error('expected a banner')
    render(banner)
    expect(screen.getByText('Try 2 of 3')).toBeInTheDocument()
  })

  it('shows the practice banner for a practice attempt, whatever the try limit', () => {
    const banner = solvingAttemptBanner(view('practice', 4, 3), false)
    if (banner === null) throw new Error('expected a banner')
    render(banner)
    expect(screen.getByText('Practice attempt')).toBeInTheDocument()
    expect(screen.queryByText(/^Try /)).not.toBeInTheDocument()
  })
})
