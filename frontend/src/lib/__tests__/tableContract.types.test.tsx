import { describe, it, expect } from 'vitest'
import { serverCol, type FiltersOf, type ServerColumn } from '../../components/ServerDataTable'
import { contractQuery, contractUrl, tableSource, type TableSource } from '../tableContract'
import { tableContracts } from '../../generated/tableContracts'

const icon = (): null => null

interface Row { id: number; name: string }
type Subsets = TableSource<typeof tableContracts.subsets, Row>
type Whitelist = TableSource<typeof tableContracts.adminWhitelist, Row>

describe('TableContract types', () => {
  it('accepts filters the contract declares', () => {
    const filters: FiltersOf<Subsets> = [
      { type: 'date', key: 'date', label: 'Date', icon },
      { type: 'search', key: 'q' },
      {
        type: 'multi',
        key: 'status',
        label: 'Status',
        icon,
        options: {
          draft: { label: 'Draft', icon: null },
          filled: { label: 'Filled', icon: null },
          locked: { label: 'Locked', icon: null },
        },
      },
    ]
    expect(filters).toHaveLength(3)
  })

  it('rejects filters, labels and sorting the contract does not declare', () => {
    const undeclaredKey: FiltersOf<Subsets> = [
      // @ts-expect-error runCount is not a filter of the subsets contract
      { type: 'range', key: 'runCount', label: 'Runs', icon, min: 0, max: 10 },
    ]
    const wrongKind: FiltersOf<Subsets> = [
      // @ts-expect-error date is a date filter, not a multi filter
      { type: 'multi', key: 'date', label: 'Date', icon, options: {} },
    ]
    const missingLabel: FiltersOf<Whitelist> = [
      {
        type: 'multi',
        key: 'status',
        label: 'Status',
        icon,
        // @ts-expect-error every contract value needs a label
        options: { registered: { label: 'Registered', icon: null } },
      },
    ]
    const unknownLabel: FiltersOf<Whitelist> = [
      {
        type: 'multi',
        key: 'status',
        label: 'Status',
        icon,
        options: {
          registered: { label: 'Registered', icon: null },
          pending: { label: 'Pending', icon: null },
          // @ts-expect-error banned is not a value of the whitelist status filter
          banned: { label: 'Banned', icon: null },
        },
      },
    ]
    const nullableByHand: FiltersOf<Subsets> = [
      // @ts-expect-error nullability comes from the contract operators
      { type: 'date', key: 'date', label: 'Date', icon, nullable: true },
    ]
    const searchWithoutContract: FiltersOf<TableSource<typeof tableContracts.attemptHistory, Row>> = [
      // @ts-expect-error the attempt history contract has no search
      { type: 'search', key: 'q' },
    ]
    const sortableByHand: ServerColumn<Row>[] = [
      // @ts-expect-error sortability comes from the contract sorts
      serverCol<Row>({ accessorKey: 'name', header: 'Name', enableSorting: true, meta: { icon } }),
    ]
    expect([undeclaredKey, wrongKind, missingLabel, unknownLabel, nullableByHand, searchWithoutContract, sortableByHand]).toHaveLength(7)
  })

  it('requires path params and declared params when building a source', () => {
    const make = tableSource<Row>()
    // @ts-expect-error the subset runs contract needs its subset_id path param
    make(tableContracts.subsetRuns)
    // @ts-expect-error trainingId is not a param of the subsets contract
    make(tableContracts.subsets, { params: { trainingId: 1 } })
    // @ts-expect-error locked is a bool param
    make(tableContracts.subsets, { params: { locked: 'yes' } })
    const ok = make(tableContracts.subsetRuns, { path: { subset_id: 3 } })
    expect(ok.contract.name).toBe('subsetRuns')
  })
})

describe('contract URLs', () => {
  it('fills path params and serialises the wire format', () => {
    const query = contractQuery(
      { filters: { userId: ['is', '1', '2'], q: ['abc'] }, page: 2, pageSize: 20, sort: { key: 'startedAt', dir: 'asc' } },
      { params: { locked: true, tz: undefined }, filters: { scheduleId: ['is', '7'] } },
    )
    expect(contractUrl(tableContracts.subsetRuns, query, { subset_id: 5 })).toBe(
      '/subsets/5/runs?page=2&pageSize=20&userId=is&userId=1&userId=2&q=abc&scheduleId=is&scheduleId=7&sort=startedAt%3Aasc&locked=true',
    )
  })

  it('omits false flags', () => {
    const query = contractQuery({ filters: {}, page: 1, pageSize: 10 }, { params: { locked: false } })
    expect(query.toString()).toBe('page=1&pageSize=10')
  })
})
