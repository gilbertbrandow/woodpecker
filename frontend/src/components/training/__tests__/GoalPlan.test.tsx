import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { GoalPlan, formatSolveWindow, goalFromTarget, type Goal } from '../GoalPlan'
import type { StatusValue } from '../../StatusBadge'

const NONE: Goal = { accuracy: null, minSeconds: null, maxSeconds: null }

function renderPlan(statuses: StatusValue[], editable = true) {
  const onChange = vi.fn()
  const onCommit = vi.fn()
  const plan: Goal[] = statuses.map((_, i) => (i === 0 ? { accuracy: 80, minSeconds: 30, maxSeconds: 90 } : NONE))
  render(<GoalPlan statuses={statuses} plan={plan} onChange={onChange} onCommit={onCommit} editable={editable} />)
  return { onChange, onCommit }
}

function row(name: string): HTMLElement {
  const cell = screen.getByRole('cell', { name })
  const tr = cell.closest('tr')
  if (tr === null) throw new Error(`no row for ${name}`)
  return tr
}

describe('goalFromTarget', () => {
  it('reads a run target, or no goal at all', () => {
    expect(goalFromTarget(undefined)).toEqual(NONE)
    expect(goalFromTarget({ runIndex: 0, targetAccuracy: 90, targetMinSolveSeconds: null, targetMaxSolveSeconds: 60 })).toEqual({ accuracy: 90, minSeconds: null, maxSeconds: 60 })
  })
})

describe('formatSolveWindow', () => {
  it('shows a window, a limit, or nothing', () => {
    expect(formatSolveWindow({ accuracy: null, minSeconds: 30, maxSeconds: 90 })).toBe('0:30 – 1:30')
    expect(formatSolveWindow({ accuracy: null, minSeconds: null, maxSeconds: 90 })).toBe('≤ 1:30')
    expect(formatSolveWindow(NONE)).toBe('—')
  })
})

describe('GoalPlan', () => {
  it('lists every run with its goals', () => {
    renderPlan(['in_progress', 'not_started'])
    expect(row('Run 1')).toHaveTextContent('80%')
    expect(row('Run 1')).toHaveTextContent('0:30 – 1:30')
    expect(row('Run 2')).toHaveTextContent('—')
  })

  it('opens the first run that can still change', () => {
    renderPlan(['completed', 'in_progress', 'not_started'])
    expect(screen.getByRole('heading', { name: 'Run 2 goals' })).toBeInTheDocument()
  })

  it('switches to another open run, but not to an ended one', () => {
    renderPlan(['completed', 'in_progress', 'not_started'])
    fireEvent.click(row('Run 3'))
    expect(screen.getByRole('heading', { name: 'Run 3 goals' })).toBeInTheDocument()
    fireEvent.click(row('Run 1'))
    expect(screen.getByRole('heading', { name: 'Run 3 goals' })).toBeInTheDocument()
  })

  it('saves a goal for the run being edited', () => {
    const { onChange, onCommit } = renderPlan(['completed', 'in_progress', 'not_started'])
    fireEvent.click(row('Run 3'))
    fireEvent.click(screen.getAllByRole('radio', { name: 'Target' })[0])
    const goal = { accuracy: 80, minSeconds: null, maxSeconds: null }
    expect(onChange).toHaveBeenCalledWith(2, goal)
    expect(onCommit).toHaveBeenCalledWith(2, goal)
  })

  it('offers no editor when the plan cannot change', () => {
    renderPlan(['in_progress', 'not_started'], false)
    expect(screen.queryByRole('heading', { name: /goals$/ })).not.toBeInTheDocument()
  })

  it('offers no editor once every run has ended', () => {
    renderPlan(['completed', 'aborted'])
    expect(screen.queryByRole('heading', { name: /goals$/ })).not.toBeInTheDocument()
  })
})
