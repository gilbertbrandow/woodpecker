import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { TryCountBanner } from '../TryCountBanner'

describe('TryCountBanner', () => {
  it('shows the try number and that a miss brings the puzzle back', () => {
    render(<TryCountBanner current={1} max={3} />)
    expect(screen.getByText('Try 1 of 3')).toBeInTheDocument()
    expect(screen.getByText('Returns later if missed')).toBeInTheDocument()
  })

  it('says a miss on the last try does not bring the puzzle back', () => {
    render(<TryCountBanner current={3} max={3} />)
    expect(screen.getByText('Won\u2019t return if missed')).toBeInTheDocument()
  })
})
