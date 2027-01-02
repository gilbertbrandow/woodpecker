import { useState } from 'react'
import { describe, expect, it, vi, beforeEach } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { Lock, Play, Trash2 } from 'lucide-react'
import { TooltipProvider } from '../../ui/tooltip'
import { EntityPage, type EntityAction, type EntityTab, type OverflowAction } from '../EntityPage'
import type { EntityIdentity } from '../EntityHeader'
import { toast } from '../../../lib/toast'
import { formatDate } from '../../../lib/utils'

vi.mock('../../../lib/toast', () => ({ toast: { success: vi.fn() } }))

const identity: EntityIdentity = {
  concept: 'Subset',
  title: 'Forks',
  status: 'draft',
  creator: { id: 1, displayName: 'Simon', avatarUrl: null, isPresent: false, countryCode: null },
  dated: { verb: 'Created', iso: '2027-01-01T10:00:00Z' },
  basics: [],
}

type Key = 'configuration' | 'overview'

const tabs: EntityTab<Key>[] = [
  { key: 'configuration', label: 'Configuration', title: 'How the puzzles are picked', description: 'Setup', content: <p>config body</p> },
  { key: 'overview', label: 'Overview', title: "What's inside", description: 'Stats', content: <p>overview body</p> },
]

function Page({ primary, overflow }: { primary: EntityAction | null; overflow?: OverflowAction[] }): React.ReactElement {
  const [tab, setTab] = useState<Key>('configuration')
  return (
    <TooltipProvider>
      <EntityPage identity={identity} tabs={tabs} tab={tab} onTabChange={setTab} primary={primary} overflow={overflow} />
    </TooltipProvider>
  )
}

function openMenu(): void {
  fireEvent.pointerDown(screen.getByRole('button', { name: 'More actions' }), { button: 0, ctrlKey: false, pointerType: 'mouse' })
}

beforeEach(() => {
  Element.prototype.scrollBy = vi.fn()
  vi.mocked(toast.success).mockClear()
})

describe('EntityPage', () => {
  it('draws the identity and the active tab with its title', () => {
    render(<Page primary={null} />)
    expect(screen.getByRole('heading', { level: 1, name: 'Forks' })).toBeInTheDocument()
    expect(screen.getByText(/^Created/)).toHaveTextContent(`Created ${formatDate('2027-01-01T10:00:00Z')}`)
    expect(screen.getByRole('heading', { level: 2, name: 'How the puzzles are picked' })).toBeInTheDocument()
    expect(screen.getByText('config body')).toBeInTheDocument()
  })

  it('switches tabs', () => {
    render(<Page primary={null} />)
    fireEvent.mouseDown(screen.getByRole('tab', { name: 'Overview' }), { button: 0, ctrlKey: false })
    expect(screen.getByRole('tab', { name: 'Overview' })).toHaveAttribute('data-state', 'active')
    expect(screen.getByText('overview body')).toBeInTheDocument()
  })

  it('runs the primary action', () => {
    const onSelect = vi.fn()
    render(<Page primary={{ label: 'Fill', icon: Play, onSelect }} />)
    fireEvent.click(screen.getByRole('button', { name: 'Fill' }))
    expect(onSelect).toHaveBeenCalledOnce()
  })

  it('keeps a disabled action visible, inert and explains why', async () => {
    const onSelect = vi.fn()
    render(<Page primary={{ label: 'Start training', icon: Play, onSelect, disabledReason: 'Finish or abort your run in "Forks" first.' }} />)
    const button = screen.getByRole('button', { name: 'Start training' })
    expect(button).toHaveAttribute('aria-disabled', 'true')
    fireEvent.click(button)
    expect(onSelect).not.toHaveBeenCalled()
    fireEvent.focus(button)
    expect(await screen.findAllByText('Finish or abort your run in "Forks" first.')).not.toHaveLength(0)
  })

  it('runs an overflow action from the menu', async () => {
    const onSelect = vi.fn()
    render(<Page primary={null} overflow={[{ label: 'Rename', icon: Lock, onSelect }]} />)
    openMenu()
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Rename' }))
    expect(onSelect).toHaveBeenCalledOnce()
  })

  it('confirms through the shared dialog and toasts when done', async () => {
    const onConfirm = vi.fn(() => Promise.resolve(true))
    render(<Page primary={null} overflow={[{ label: 'Delete draft', icon: Trash2, confirm: 'delete', onConfirm }]} />)
    openMenu()
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Delete draft' }))
    expect(await screen.findByRole('alertdialog', { name: 'Delete this subset?' })).toBeInTheDocument()
    expect(screen.getByText('"Forks" is removed for good. This cannot be undone.')).toBeInTheDocument()
    expect(onConfirm).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    expect(onConfirm).toHaveBeenCalledOnce()
    await waitFor(() => { expect(toast.success).toHaveBeenCalledWith('Subset deleted') })
  })

  it('does not toast when the confirmed action fails', async () => {
    const onConfirm = vi.fn(() => Promise.resolve(false))
    render(<Page primary={{ label: 'Lock subset', icon: Lock, confirm: 'lock', onConfirm }} />)
    fireEvent.click(screen.getByRole('button', { name: 'Lock subset' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Lock' }))
    await waitFor(() => { expect(onConfirm).toHaveBeenCalledOnce() })
    expect(toast.success).not.toHaveBeenCalled()
  })

  it('cancelling the dialog leaves the action undone', async () => {
    const onConfirm = vi.fn(() => Promise.resolve(true))
    render(<Page primary={{ label: 'Lock subset', icon: Lock, confirm: 'lock', onConfirm }} />)
    fireEvent.click(screen.getByRole('button', { name: 'Lock subset' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }))
    expect(onConfirm).not.toHaveBeenCalled()
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
  })
})
