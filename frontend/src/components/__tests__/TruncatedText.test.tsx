import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { TooltipProvider } from '../ui/tooltip'
import { TruncatedText } from '../TruncatedText'

function stubWidths(scrollWidth: number, clientWidth: number): void {
  vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockReturnValue(scrollWidth)
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(clientWidth)
}

function renderText(): void {
  render(
    <TooltipProvider delayDuration={0}>
      <TruncatedText text="A very long subset name" />
    </TooltipProvider>,
  )
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('TruncatedText', () => {
  it('shows the full text in a tooltip when it is cut off', async () => {
    stubWidths(400, 120)
    renderText()
    fireEvent.focus(screen.getByText('A very long subset name'))
    expect(await screen.findByRole('tooltip')).toHaveTextContent('A very long subset name')
  })

  it('shows no tooltip when the text fits', () => {
    stubWidths(120, 120)
    renderText()
    fireEvent.focus(screen.getByText('A very long subset name'))
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()
  })
})
