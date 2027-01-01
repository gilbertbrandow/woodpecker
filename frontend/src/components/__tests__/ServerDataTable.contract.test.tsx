import { vi, beforeEach, describe, it, expect } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import { TooltipProvider } from '../ui/tooltip'
import { ServerDataTable, serverActionCol, serverCol, type FiltersOf, type ServerColumn } from '../ServerDataTable'
import type { TableFetchParams, TablePage, TableSource } from '../../lib/tableContract'

const urlTokens = new Map<string, string[]>()
const setParams = vi.fn()

vi.mock('../../hooks/useTableUrlSync', () => ({
  useTableUrlSync: () => ({
    getParam: (key: string) => urlTokens.get(key)?.[0] ?? null,
    getMultiParam: (key: string) => urlTokens.get(key) ?? [],
    setParams: (updates: Record<string, unknown>) => { setParams(updates) },
  }),
}))

const fixtureContract = {
  name: 'fixture',
  path: '/fixture',
  pathParams: [],
  search: true,
  filters: {
    status: { kind: 'multi', ops: ['is', 'is_not'], valueType: 'str', values: ['joined', 'pending'] },
    createdAt: { kind: 'date', ops: ['after', 'before'], valueType: 'str' },
    userId: { kind: 'entity', ops: ['is', 'is_not'], valueType: 'int' },
    count: { kind: 'range', ops: ['gte', 'between'], valueType: 'str' },
    level: { kind: 'multi', ops: ['is', 'is_not'], valueType: 'int', values: null },
  },
  sorts: ['name', 'createdAt'],
  defaultSort: { key: 'createdAt', dir: 'desc' },
  params: {},
} as const

interface Row { id: number; name: string; email: string }
type FixtureSource = TableSource<typeof fixtureContract, Row>

const columns: ServerColumn<Row>[] = [
  serverCol<Row>({ accessorKey: 'name', header: 'Name', meta: { icon: () => <span /> } }),
  serverCol<Row>({ accessorKey: 'email', header: 'Email', meta: { icon: () => <span /> } }),
]

const filters: FiltersOf<FixtureSource> = [
  {
    type: 'multi',
    key: 'status',
    label: 'Status',
    icon: () => <span />,
    options: {
      joined: { label: 'Joined', icon: <span /> },
      pending: { label: 'Pending', icon: <span /> },
    },
  },
  { type: 'date', key: 'createdAt', label: 'Created', icon: () => <span /> },
  {
    type: 'entity',
    key: 'userId',
    label: 'User',
    render: () => null,
    serialize: (items: unknown[]) => items.map(String),
    resolveIds: () => Promise.resolve([]),
  },
  { type: 'range', key: 'count', label: 'Count', min: 0, max: 100 },
  {
    type: 'multi',
    key: 'level',
    label: 'Level',
    options: [
      { value: '1', label: 'One', icon: <span /> },
      { value: '2', label: 'Two', icon: <span /> },
    ],
  },
  { type: 'search', key: 'q' },
]

function fixtureSource(): { source: FixtureSource; fetch: ReturnType<typeof vi.fn<(p: TableFetchParams) => Promise<TablePage<Row>>>> } {
  const fetch = vi.fn<(p: TableFetchParams) => Promise<TablePage<Row>>>().mockResolvedValue({ items: [], total: 0 })
  return { source: { contract: fixtureContract, fetch }, fetch }
}

function renderTable(source: FixtureSource, initialFilterTokens?: { status?: string[] }): void {
  render(
    <TooltipProvider>
      <ServerDataTable
        pinnedColumns={1}
        source={source}
        columns={columns}
        filters={filters}
        pageSize={20}
        initialFilterTokens={initialFilterTokens}
      />
    </TooltipProvider>,
  )
}

async function firstFetch(fetch: ReturnType<typeof fixtureSource>['fetch']): Promise<TableFetchParams> {
  await waitFor(() => { expect(fetch).toHaveBeenCalled(); })
  return fetch.mock.calls[0][0]
}

function filterTokens(params: TableFetchParams, key: string): string[] {
  return Object.hasOwn(params.filters, key) ? params.filters[key] : []
}

describe('ServerDataTable pinning', () => {
  it('pins the columns it is given and an end-pinned action column', async () => {
    const { source, fetch } = fixtureSource()
    render(
      <TooltipProvider>
        <ServerDataTable
          pinnedColumns={1}
          source={source}
          columns={[...columns, serverActionCol<Row>({ id: 'actions', header: 'Actions', meta: { pinEnd: true } })]}
          pageSize={20}
        />
      </TooltipProvider>,
    )
    await firstFetch(fetch)
    const [name, email, actions] = screen.getAllByRole('columnheader')
    expect(name).toHaveClass('sticky', 'left-0')
    expect(name).toHaveAttribute('data-side-scroll-pin', 'start')
    expect(email).not.toHaveClass('sticky')
    expect(actions).toHaveClass('sticky', 'right-0')
    expect(actions).toHaveAttribute('data-side-scroll-pin', 'end')
  })
})

describe('ServerDataTable driven by a TableContract', () => {
  beforeEach(() => {
    urlTokens.clear()
    setParams.mockClear()
  })

  it('sorts by the contract default on the first fetch', async () => {
    const { source, fetch } = fixtureSource()
    renderTable(source)
    expect((await firstFetch(fetch)).sort).toEqual({ key: 'createdAt', dir: 'desc' })
  })

  it('keeps a declared sort from the URL', async () => {
    urlTokens.set('sort', ['name:asc'])
    const { source, fetch } = fixtureSource()
    renderTable(source)
    expect((await firstFetch(fetch)).sort).toEqual({ key: 'name', dir: 'asc' })
  })

  it('drops an undeclared sort from the URL and falls back to the default', async () => {
    urlTokens.set('sort', ['email:asc'])
    const { source, fetch } = fixtureSource()
    renderTable(source)
    expect((await firstFetch(fetch)).sort).toEqual({ key: 'createdAt', dir: 'desc' })
    expect(setParams).toHaveBeenCalledWith({ sort: null })
  })

  it('drops a filter whose operator the contract does not declare', async () => {
    urlTokens.set('createdAt', ['between', '2026-01-01', '2026-02-01'])
    const { source, fetch } = fixtureSource()
    renderTable(source)
    expect(filterTokens(await firstFetch(fetch), 'createdAt')).toEqual([])
  })

  it('drops a multi filter with a value the contract does not declare', async () => {
    urlTokens.set('status', ['is', 'banned'])
    const { source, fetch } = fixtureSource()
    renderTable(source)
    expect(filterTokens(await firstFetch(fetch), 'status')).toEqual([])
  })

  it('keeps a declared multi filter from the URL', async () => {
    urlTokens.set('status', ['is_not', 'pending'])
    const { source, fetch } = fixtureSource()
    renderTable(source)
    expect((await firstFetch(fetch)).filters.status).toEqual(['is_not', 'pending'])
  })

  it.each([
    ['userId', ['is', 'abc']],
    ['count', ['gte', 'lots']],
    ['count', ['gte', 'NaN']],
    ['count', ['between', '5']],
    ['createdAt', ['after', '2026-13-45']],
    ['createdAt', ['after', 'yesterday']],
    ['level', ['is', 'two']],
  ])('drops %s %j whose values the contract cannot parse', async (key, tokens) => {
    urlTokens.set(key, tokens)
    const { source, fetch } = fixtureSource()
    renderTable(source)
    expect((await firstFetch(fetch)).filters[key] ?? []).toEqual([])
  })

  it.each([
    ['userId', ['is', '7']],
    ['count', ['between', '5', '10']],
    ['createdAt', ['after', '2026-02-28']],
    ['level', ['is_not', '2']],
  ])('keeps %s %j whose values the contract accepts', async (key, tokens) => {
    urlTokens.set(key, tokens)
    const { source, fetch } = fixtureSource()
    renderTable(source)
    expect((await firstFetch(fetch)).filters[key]).toEqual(tokens)
  })

  it('applies the seeded filter on the first fetch when the URL has none', async () => {
    const { source, fetch } = fixtureSource()
    renderTable(source, { status: ['is_not', 'joined'] })
    expect((await firstFetch(fetch)).filters.status).toEqual(['is_not', 'joined'])
  })

  it('lets the URL value win over the seeded filter', async () => {
    urlTokens.set('status', ['is', 'pending'])
    const { source, fetch } = fixtureSource()
    renderTable(source, { status: ['is_not', 'joined'] })
    expect((await firstFetch(fetch)).filters.status).toEqual(['is', 'pending'])
  })

  it('offers sorting only on columns the contract declares', async () => {
    const { source, fetch } = fixtureSource()
    fetch.mockResolvedValue({ items: [{ id: 1, name: 'a', email: 'a@x' }], total: 1 })
    renderTable(source)
    await screen.findByText('a')
    expect(screen.getByRole('button', { name: /Name/ })).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Email/ })).toBeNull()
  })
})
