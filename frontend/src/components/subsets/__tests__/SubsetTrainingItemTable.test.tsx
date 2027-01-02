import { describe, expect, it, vi, beforeEach } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { TooltipProvider } from '../../ui/tooltip'
import { SubsetTrainingItemTable } from '../SubsetTrainingItemTable'
import type { SubsetTrainingItemListItem } from '../../../lib/api'
import { request } from '../../../lib/request'
import { toast } from '../../../lib/toast'

vi.mock('../../../lib/request', () => ({ request: vi.fn() }))
vi.mock('../../../lib/toast', () => ({ toast: { success: vi.fn() } }))
vi.mock('../../../hooks/useTableUrlSync', () => ({
  useTableUrlSync: () => ({ getParam: () => null, getMultiParam: () => [], setParams: () => undefined }),
}))

function item(id: number, position: number): SubsetTrainingItemListItem {
  return {
    trainingItemId: id,
    position,
    source: { sourceType: 'LICHESS_TACTIC', displayId: `p${String(id)}`, rating: 1500, themes: [] },
    ratingDisplay: '1500',
    popularity: 90,
    nbPlays: 1000,
    analysisUrl: `https://lichess.org/training/p${String(id)}`,
  }
}

const calls: { path: string; method: string }[] = []

beforeEach(() => {
  calls.length = 0
  vi.mocked(toast.success).mockClear()
  vi.mocked(request).mockImplementation((path: string, init?: RequestInit) => {
    calls.push({ path, method: init?.method ?? 'GET' })
    if (init?.method === undefined) return Promise.resolve({ items: [item(11, 0), item(12, 1)], total: 2 })
    return Promise.resolve(undefined)
  })
})

function show(editable: boolean, onPuzzlesChange = vi.fn()) {
  render(<TooltipProvider><SubsetTrainingItemTable subsetId={7} editable={editable} onPuzzlesChange={onPuzzlesChange} /></TooltipProvider>)
  return onPuzzlesChange
}

function deletes(): string[] {
  return calls.filter((c) => c.method === 'DELETE').map((c) => c.path)
}

describe('SubsetTrainingItemTable', () => {
  it('lists puzzles read-only when the subset cannot change', async () => {
    show(false)
    expect(await screen.findAllByLabelText('Open on Lichess')).toHaveLength(2)
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Remove puzzle' })).not.toBeInTheDocument()
  })

  it('removes one puzzle, offers undo, and tells the page', async () => {
    const onPuzzlesChange = show(true)
    const [first] = await screen.findAllByRole('button', { name: 'Remove puzzle' })
    fireEvent.click(first)
    await waitFor(() => { expect(onPuzzlesChange).toHaveBeenCalledOnce() })
    expect(deletes()).toEqual(['/subsets/7/puzzles/11'])

    const [title, options] = vi.mocked(toast.success).mock.calls[0] ?? []
    expect(title).toBe('Puzzle removed')
    const action = options?.action
    if (typeof action !== 'object' || action === null || !('onClick' in action)) throw new Error('no undo action')
    fireEvent.click(render(<button type="button" onClick={action.onClick}>Undo</button>).getByRole('button', { name: 'Undo' }))
    await waitFor(() => { expect(calls.some((c) => c.method === 'PUT' && c.path === '/subsets/7/puzzles/11')).toBe(true) })
    await waitFor(() => { expect(onPuzzlesChange).toHaveBeenCalledTimes(2) })
  })

  it('removes the selected puzzles together', async () => {
    show(true)
    expect(await screen.findAllByRole('checkbox', { name: 'Select puzzle' })).toHaveLength(2)
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select all puzzles on this page' }))
    expect(screen.getByText('2 selected')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Remove selected' }))
    await waitFor(() => { expect(deletes().sort()).toEqual(['/subsets/7/puzzles/11', '/subsets/7/puzzles/12']) })
    await waitFor(() => { expect(toast.success).toHaveBeenCalledWith('2 puzzles removed', expect.anything()) })
  })

  it('keeps what was removed when part of a bulk removal fails', async () => {
    const onPuzzlesChange = show(true)
    vi.mocked(request).mockImplementation((path: string, init?: RequestInit) => {
      calls.push({ path, method: init?.method ?? 'GET' })
      if (init?.method === undefined) return Promise.resolve({ items: [item(11, 0), item(12, 1)], total: 2 })
      if (path.endsWith('/12')) return Promise.reject(new Error('gone'))
      return Promise.resolve(undefined)
    })
    expect(await screen.findAllByRole('checkbox', { name: 'Select puzzle' })).toHaveLength(2)
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select all puzzles on this page' }))
    fireEvent.click(screen.getByRole('button', { name: 'Remove selected' }))
    await waitFor(() => { expect(toast.success).toHaveBeenCalledWith('Puzzle removed', expect.anything()) })
    expect(onPuzzlesChange).toHaveBeenCalledOnce()
  })
})
