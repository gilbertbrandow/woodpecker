import { vi, beforeEach, describe, it, expect } from 'vitest'
import { render, waitFor } from '@testing-library/react'
import { TooltipProvider } from '@radix-ui/react-tooltip'
import type { ColumnDef, StockFeatures } from '@tanstack/react-table'
import { ServerDataTable, type FetchParams } from '../ServerDataTable'
import { col } from '../DataTable'

const urlTokens: Record<string, string[]> = {}

vi.mock('../../hooks/useTableUrlSync', () => ({
  useTableUrlSync: () => ({
    getParam: (key: string) => urlTokens[key]?.[0] ?? null,
    getMultiParam: (key: string) => urlTokens[key] ?? [],
    setParams: () => {},
  }),
}))

type Row = { id: number; name: string }

const columns: ColumnDef<StockFeatures, Row>[] = [
  col<Row>({ id: 'name', header: 'Name', accessorKey: 'name', meta: { icon: () => <span /> } }),
]

const filters = [
  {
    type: 'multi' as const,
    key: 'status',
    label: 'Status',
    icon: () => <span />,
    options: [
      { value: 'joined', label: 'Joined', icon: <span /> },
      { value: 'pending', label: 'Pending', icon: <span /> },
    ],
  },
]

const initialFilterTokens = { status: ['is_not', 'joined'] }

function renderTable(fetchData: (params: FetchParams) => Promise<{ items: Row[]; total: number }>): void {
  render(
    <TooltipProvider>
      <ServerDataTable<Row>
        columns={columns}
        filters={filters}
        pageSize={20}
        initialSorting={[]}
        initialFilterTokens={initialFilterTokens}
        fetchData={fetchData}
      />
    </TooltipProvider>,
  )
}

describe('ServerDataTable initialFilterTokens', () => {
  beforeEach(() => {
    for (const key of Object.keys(urlTokens)) delete urlTokens[key]
  })

  it('applies the seeded filter on the first fetch when the URL has none', async () => {
    const fetchData = vi.fn().mockResolvedValue({ items: [], total: 0 })
    renderTable(fetchData)

    await waitFor(() => expect(fetchData).toHaveBeenCalled())
    expect(fetchData.mock.calls[0][0].filters.status).toEqual(['is_not', 'joined'])
  })

  it('lets the URL value win over the seeded filter', async () => {
    urlTokens.status = ['is', 'pending']
    const fetchData = vi.fn().mockResolvedValue({ items: [], total: 0 })
    renderTable(fetchData)

    await waitFor(() => expect(fetchData).toHaveBeenCalled())
    expect(fetchData.mock.calls[0][0].filters.status).toEqual(['is', 'pending'])
  })
})
