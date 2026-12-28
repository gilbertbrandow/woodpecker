import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { TooltipProvider } from '../../../components/ui/tooltip'
import { RunPaceCard } from '../RunPaceCard'

describe('RunPaceCard slim', () => {
  it('hides the heading', () => {
    render(
      <TooltipProvider>
        <RunPaceCard chartData={null} slim />
      </TooltipProvider>,
    )
    expect(screen.queryByText('Pace')).not.toBeInTheDocument()
  })
})
