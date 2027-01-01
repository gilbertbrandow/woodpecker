import type * as React from 'react'
import { vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { TooltipProvider } from '../ui/tooltip'
import { DataTable, col } from '../DataTable'
import type { StockFeatures } from '@tanstack/react-table'
import type { ColumnDef } from '@tanstack/react-table'
import { noop } from '../../lib/noop'

vi.mock('../../hooks/useTableUrlSync', () => ({
  useTableUrlSync: () => ({
    getParam: () => null,
    getMultiParam: () => [],
    setParams: noop,
  }),
}))

interface Row { id: number; name: string; score: number }

const columns: ColumnDef<StockFeatures, Row>[] = [
  col<Row>({
    id: 'name',
    header: 'Name',
    accessorKey: 'name',
    meta: { icon: () => <span /> },
  }),
  {
    id: 'score',
    header: 'Score',
    accessorKey: 'score',
  },
]

const withActions: ColumnDef<StockFeatures, Row>[] = [
  ...columns,
  { id: 'open', header: 'Open', cell: () => 'Open row', meta: { pinEnd: true } },
  { id: 'remove', header: 'Remove', cell: () => 'Remove row', meta: { pinEnd: true } },
]

const data: Row[] = [
  { id: 1, name: 'Alice', score: 90 },
  { id: 2, name: 'Bob', score: 70 },
  { id: 3, name: 'Charlie', score: 80 },
]

function wrap(ui: React.ReactElement) {
  return render(<TooltipProvider>{ui}</TooltipProvider>)
}

function nameOrder() {
  return screen
    .getAllByRole('cell')
    .map((c) => c.textContent)
    .filter((t) => ['Alice', 'Bob', 'Charlie'].includes(t))
}

describe('DataTable', () => {
  it('renders all rows', () => {
    wrap(<DataTable pinnedColumns={1} columns={columns} data={data} tableId={false} />)
    expect(screen.getByText('Alice')).toBeInTheDocument()
    expect(screen.getByText('Bob')).toBeInTheDocument()
    expect(screen.getByText('Charlie')).toBeInTheDocument()
  })

  it('renders column headers with sort buttons', () => {
    wrap(<DataTable pinnedColumns={1} columns={columns} data={data} tableId={false} />)
    expect(screen.getByRole('button', { name: /Name/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Score/i })).toBeInTheDocument()
  })

  it('applies initialSorting (ascending by score)', () => {
    wrap(
      <DataTable
        pinnedColumns={1}
        columns={columns}
        data={data}
        tableId={false}
        initialSorting={[{ id: 'score', desc: false }]}
      />,
    )
    expect(nameOrder()).toEqual(['Bob', 'Charlie', 'Alice'])
  })

  it('applies initialSorting (descending by score)', () => {
    wrap(
      <DataTable
        pinnedColumns={1}
        columns={columns}
        data={data}
        tableId={false}
        initialSorting={[{ id: 'score', desc: true }]}
      />,
    )
    expect(nameOrder()).toEqual(['Alice', 'Charlie', 'Bob'])
  })

  it('renders the search input', () => {
    wrap(<DataTable pinnedColumns={1} columns={columns} data={data} tableId={false} />)
    expect(screen.getByPlaceholderText('Search…')).toBeInTheDocument()
  })

  it('shows empty message when data is empty', () => {
    wrap(<DataTable pinnedColumns={1} columns={columns} data={[]} tableId={false} emptyMessage="Nothing here" />)
    expect(screen.getByText('Nothing here')).toBeInTheDocument()
  })

  it('shows spinner when loading with no data', () => {
    const { container } = wrap(<DataTable pinnedColumns={1} columns={columns} data={[]} loading tableId={false} />)
    expect(container.querySelector('.animate-spin')).toBeInTheDocument()
  })

  it('pins the first pinnedColumns cells to the start edge, marking the last one', () => {
    wrap(<DataTable pinnedColumns={2} columns={withActions} data={data} tableId={false} />)
    const [name, score, open] = within(screen.getAllByRole('row')[1]).getAllByRole('cell')
    expect(name).toHaveClass('sticky', 'left-0')
    expect(name).not.toHaveAttribute('data-side-scroll-pin')
    expect(score).toHaveClass('sticky', 'left-[var(--pin-left-1)]')
    expect(score).toHaveAttribute('data-side-scroll-pin', 'start')
    expect(open).not.toHaveClass('left-0')
  })

  it('leaves unpinned cells in the scrolling area', () => {
    wrap(<DataTable pinnedColumns={1} columns={withActions} data={data} tableId={false} />)
    const score = within(screen.getAllByRole('row')[1]).getAllByRole('cell')[1]
    expect(score).not.toHaveClass('sticky')
  })

  it('pins pinEnd columns to the end edge with a border only before the first', () => {
    wrap(<DataTable pinnedColumns={1} columns={withActions} data={data} tableId={false} />)
    for (const row of screen.getAllByRole('row')) {
      const cells = within(row).queryAllByRole('cell').concat(within(row).queryAllByRole('columnheader'))
      const open = cells.find((c) => c.textContent.startsWith('Open'))
      const remove = cells.find((c) => c.textContent.startsWith('Remove'))
      expect(open).toHaveClass('sticky', 'right-0')
      expect(open).toHaveAttribute('data-side-scroll-pin', 'end')
      expect(open?.className).toContain('shadow-[inset_1px_0_0_hsl(var(--border))]')
      expect(remove).toHaveClass('sticky', 'right-0')
      expect(remove).not.toHaveAttribute('data-side-scroll-pin')
      expect(remove?.className).not.toContain('shadow-')
    }
  })
})
