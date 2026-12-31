import { render, screen } from '@testing-library/react'
import { StatGroup, statGroupColumns } from '../StatGroup'

describe('StatGroup', () => {
  it('renders each stat as a term and its value', () => {
    render(
      <StatGroup
        stats={[
          { label: 'Accuracy', value: '92%' },
          { label: 'Avg solve time', value: '0:41', detail: '-3s vs prev run' },
        ]}
      />,
    )
    expect(screen.getByText('Accuracy').tagName).toBe('DT')
    expect(screen.getByText('92%').tagName).toBe('DD')
    expect(screen.getByText('-3s vs prev run').tagName).toBe('DD')
  })

  it('leaves out the detail line when there is no detail', () => {
    const { container } = render(<StatGroup stats={[{ label: 'Puzzles', value: '100' }]} />)
    expect(container.querySelectorAll('dd')).toHaveLength(1)
  })

  it('picks columns from the number of stats', () => {
    const { container } = render(
      <StatGroup
        stats={['A', 'B', 'C', 'D'].map((label, i) => ({ label, value: String(i) }))}
      />,
    )
    expect(container.querySelector('dl')?.className).toContain('sm:grid-cols-4')
  })

  it('keeps one stat narrow and wraps more than four', () => {
    expect(statGroupColumns(1)).toContain('w-fit')
    expect(statGroupColumns(3)).toBe('grid-cols-1 sm:grid-cols-3')
    expect(statGroupColumns(6)).toContain('lg:grid-cols-4')
  })
})
