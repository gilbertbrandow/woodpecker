import type * as React from 'react'
import { useState, useEffect, useEffectEvent, useRef, useMemo, useCallback } from 'react'
import type { ColumnDef, SortingState, StockFeatures, RowData } from '@tanstack/react-table'
import { Search } from 'lucide-react'
import { DataTable } from './DataTable'
import { FilterChipBar } from './FilterChipBar'
import { Input } from './ui/input'
import { useTableUrlSync } from '../hooks/useTableUrlSync'
import { useDebounce } from '../hooks/useDebounce'
import { getHandler } from './filters'
import type { FilterValues } from './filters'
import { getStored, isStringArrayRecord, setStored } from '../lib/storage'
import type {
  ContractFilter,
  ContractFilterSpec,
  FilterKeyOf,
  ServerColumn,
  TableContract,
  TableFetchParams,
  TableSource,
} from '../lib/tableContract'

function parseSort(sortParam: string | null | undefined, sorts: readonly string[]): SortingState {
  if (!sortParam) return []
  const colonIdx = sortParam.lastIndexOf(':')
  if (colonIdx <= 0) return []
  const col = sortParam.slice(0, colonIdx)
  const dir = sortParam.slice(colonIdx + 1)
  if (!sorts.includes(col) || (dir !== 'asc' && dir !== 'desc')) return []
  return [{ id: col, desc: dir === 'desc' }]
}

export function serverCol<T extends RowData>(
  def: ServerColumn<T> & { meta: { icon: React.ComponentType<{ className?: string }> } },
): ServerColumn<T> {
  return def
}

export function serverActionCol<T extends RowData>(def: ServerColumn<T>): ServerColumn<T> {
  return { ...def, enableHiding: false }
}

function columnId(column: object): string | undefined {
  const c = column as { id?: unknown; accessorKey?: unknown }
  if (typeof c.id === 'string') return c.id
  if (typeof c.accessorKey === 'string') return c.accessorKey
  return undefined
}

function declaredFilter(contract: TableContract, key: string): ContractFilter | undefined {
  return Object.hasOwn(contract.filters, key) ? contract.filters[key] : undefined
}

function isOptionLabels(value: unknown): value is Record<string, { label: string; icon: React.ReactNode }> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function toRuntimeSpec(spec: object, contract: TableContract): FilterSpec {
  const runtime = { ...spec } as FilterSpec
  if (runtime.type === 'search') return runtime
  const declared = declaredFilter(contract, runtime.key)
  if (declared === undefined) throw new Error(`${contract.name}: filter ${runtime.key} is not declared in its TableContract`)
  const withOps = { ...runtime, allowedOps: declared.ops }
  if (withOps.type === 'custom' || withOps.type === 'set') return withOps
  const nullable = declared.ops.includes('set')
  const rawOptions: unknown = (spec as { options?: unknown }).options
  if (withOps.type === 'multi' && isOptionLabels(rawOptions)) {
    return { ...withOps, nullable, options: Object.entries(rawOptions).map(([value, o]) => ({ value, ...o })) }
  }
  return { ...withOps, nullable }
}

const INTEGER_TOKEN = /^-?\d+$/
const ISO_DATE_TOKEN = /^\d{4}-\d{2}-\d{2}$/

function isIsoDate(token: string): boolean {
  if (!ISO_DATE_TOKEN.test(token)) return false
  const parsed = new Date(`${token}T00:00:00Z`)
  return !isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === token
}

function isNumber(token: string): boolean {
  return token.trim() !== '' && Number.isFinite(Number(token))
}

function acceptsTokens(declared: ContractFilter, tokens: string[]): boolean {
  if (tokens.length === 0) return true
  const [op, ...operands] = tokens
  if (!declared.ops.includes(op)) return false
  if (op === 'set' || op === 'not_set') return operands.length === 0
  if (operands.length === 0) return false
  if (declared.kind === 'date' || declared.kind === 'range') {
    const expected = op === 'between' || op === 'not_between' ? 2 : 1
    if (operands.length !== expected) return false
    return operands.every(declared.kind === 'date' ? isIsoDate : isNumber)
  }
  const allowedValues = declared.values
  if (allowedValues && !operands.every((v) => allowedValues.includes(v))) return false
  return declared.valueType !== 'int' || operands.every((v) => INTEGER_TOKEN.test(v))
}

function isAllowedValue(
  spec: FilterSpec,
  value: unknown,
  pendingTokens: string[] | undefined,
  contract: TableContract,
): boolean {
  if (spec.type === 'search' || spec.type === 'custom') return true
  const declared = declaredFilter(contract, spec.key)
  if (declared === undefined) return false
  return acceptsTokens(declared, pendingTokens ?? getHandler(spec).getFetchParams(value, spec))
}

// ---------------------------------------------------------------------------
// Public types — defined in ./filters, re-exported here for backward compat
// ---------------------------------------------------------------------------
export type {
  FilterSpec,
  SearchFilterSpec,
  MultiFilterSpec,
  CustomFilterSpec,
  EntityFilterSpec,
  EntityVal,
  DateFilterSpec,
  RangeFilterSpec,
  DateVal,
  RangeVal,
  MultiVal,
  FilterValues,
  FilterHandler,
} from './filters'
export type { ServerColumn, FiltersOf } from '../lib/tableContract'

// Re-export for consumers that import filter types from this module
import type { FilterSpec, CustomFilterSpec, EntityFilterSpec, EntityVal } from './filters'
import { ignoreHandledError } from '../lib/noop'

export type FetchParams = TableFetchParams

type ResolvableFilterSpec = CustomFilterSpec<unknown> | EntityFilterSpec<unknown>

function resolveInstantly(spec: ResolvableFilterSpec, ids: string[]): { instant: unknown[]; unresolved: string[] } {
  const instant: unknown[] = []
  const unresolved: string[] = []
  for (const id of ids) {
    const item = spec.resolveInstant?.(id) ?? null
    if (item !== null) instant.push(item)
    else unresolved.push(id)
  }
  return { instant, unresolved }
}

function stringValue(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? (value as unknown[]) : []
}

function pendingTokensFor(pending: Record<string, string[]>, key: string): string[] | undefined {
  return Object.hasOwn(pending, key) ? pending[key] : undefined
}

function withoutKey(record: Record<string, string[]>, key: string): Record<string, string[]> {
  if (!Object.hasOwn(record, key)) return record
  return Object.fromEntries(Object.entries(record).filter(([k]) => k !== key))
}

function filterValueOf(spec: FilterSpec, values: FilterValues): unknown {
  return values[spec.key] ?? getHandler(spec).defaultValue(spec)
}

function urlTokensFor(spec: FilterSpec, values: FilterValues, pending: Record<string, string[]>): string[] {
  return pendingTokensFor(pending, spec.key) ?? getHandler(spec).toUrl(filterValueOf(spec, values), spec)
}

interface InitData {
  filterValues: FilterValues
  customUnresolved: Record<string, string[]>
  pendingFetchParams: Record<string, string[]>
  initialPage: number
  initialPageSize: number
}

export interface ServerDataTableProps<C extends TableContract, T extends RowData> {
  source: TableSource<C, T>
  // Optional namespace that prefixes all URL params, e.g. "run" → ?run_userId=…
  // Use when multiple ServerDataTables appear on the same page.
  // Pass false to disable URL sync entirely (wizard/picker tables).
  tableId?: string | false
  // Pre-seed custom filter values when no URL param is present for that key.
  // Useful for "default filter" scenarios (e.g. current user pre-selected).
  // Only applied at mount; ignored if the URL already carries a value for the key.
  initialCustomValues?: Partial<Record<FilterKeyOf<C>, unknown[]>>
  initialFilterTokens?: Partial<Record<FilterKeyOf<C>, string[]>>
  // Pre-populate the table with data on mount, skipping the initial fetch entirely.
  // The first fetch only runs when filters or page change after mount.
  initialData?: { items: T[]; total: number }
  // When this value changes the fetch effect re-runs, even if filter/page params haven't
  // changed. Use when a prop that drives fetchData (e.g. scheduleId) can change without
  // the component unmounting — changing instanceKey causes an immediate re-fetch with the
  // current fetchData closure.
  instanceKey?: string | number
  // localStorage key under which active filter state is persisted across remounts and
  // page reloads. URL params take priority over stored values; stored values take priority
  // over initialCustomValues. Written as {} when all filters are cleared (so an explicit
  // empty state is distinguishable from "never set" on the next mount).
  persistFilters?: string
  columns: ServerColumn<T>[]
  // Declared filter slots, rendered left-to-right in the filter bar.
  filters?: ContractFilterSpec<C>[]
  pageSize: number
  // Side-effect hook for callers that need the result set (e.g. updating a count badge).
  onDataChange?: (items: T[], total: number) => void
  // Increment to imperatively trigger a re-fetch (e.g. after a delete).
  refreshKey?: number | string
  onRowClick?: (row: T) => void
  getRowClassName?: (row: T) => string
  emptyMessage?: React.ReactNode
  compact?: boolean
  pageSizeOptions?: number[]
  footerRow?: React.ReactNode
  onFooterRowClick?: () => void
  title?: string
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function ServerDataTable<C extends TableContract, T extends RowData>({
  source,
  tableId,
  columns: columnsProp,
  filters: filtersProp,
  pageSize: pageSizeProp,
  onDataChange,
  refreshKey,
  instanceKey,
  onRowClick,
  getRowClassName,
  emptyMessage,
  initialCustomValues,
  initialFilterTokens,
  initialData,
  compact,
  pageSizeOptions,
  footerRow,
  onFooterRowClick,
  persistFilters,
  title,
}: ServerDataTableProps<C, T>): React.ReactElement {
  const { getParam, getMultiParam, setParams } = useTableUrlSync(tableId)
  const contract: TableContract = source.contract
  const initialSorting = useMemo<SortingState>(
    () => [{ id: contract.defaultSort.key, desc: contract.defaultSort.dir === 'desc' }],
    [contract],
  )
  const columns = useMemo<ColumnDef<StockFeatures, T>[]>(
    () =>
      columnsProp.map((c) => {
        const id = columnId(c)
        return { ...(c as ColumnDef<StockFeatures, T>), enableSorting: id !== undefined && contract.sorts.includes(id) }
      }),
    [columnsProp, contract],
  )
  const initialCustomValuesByKey = initialCustomValues as Record<string, unknown[]> | undefined
  const initialFilterTokensByKey = initialFilterTokens as Record<string, string[]> | undefined

  const [specs] = useState<FilterSpec[]>(() => (filtersProp ?? []).map((spec) => toRuntimeSpec(spec, contract)))
  const [resolvableSpecs] = useState(
    () =>
      new Map(
        specs
          .filter((s): s is ResolvableFilterSpec => s.type === 'custom' || s.type === 'entity')
          .map((s) => [s.key, s]),
      ),
  )

  const [init] = useState<InitData>(() => {
    const filterValues: FilterValues = {}
    const customUnresolved: Record<string, string[]> = {}
    const pendingFetchParams: Record<string, string[]> = {}

    const persistedFilters = persistFilters
      ? getStored(persistFilters, isStringArrayRecord)
      : null
    const getTokens = (key: string): string[] => {
      const urlTokens = getMultiParam(key)
      if (urlTokens.length > 0) return urlTokens
      return persistedFilters?.[key] ?? []
    }

    for (const spec of specs) {
      const handler = getHandler(spec)
      let value: unknown
      let unresolvedIds: string[] | undefined
      let pendingTokens: string[] | undefined
      if (spec.type === 'search') {
        const raw = getParam(spec.key) ?? persistedFilters?.[spec.key]?.[0]
        value = raw ? handler.fromUrl([raw], spec) : handler.defaultValue(spec)
      } else if (spec.type === 'entity') {
        const tokens = getTokens(spec.key)
        const op = tokens[0] === 'is' || tokens[0] === 'is_not' ? tokens[0] : 'is'
        const ids = op === tokens[0] ? tokens.slice(1) : tokens
        const initialItems = initialCustomValuesByKey?.[spec.key] ?? []
        if (ids.length === 0 && initialItems.length > 0 && persistedFilters === null) {
          value = { op: 'is', items: initialItems } satisfies EntityVal
          unresolvedIds = []
        } else {
          const { instant, unresolved } = resolveInstantly(spec, ids)
          value = { op, items: instant, pendingCount: unresolved.length > 0 ? unresolved.length : undefined } satisfies EntityVal
          unresolvedIds = unresolved
          if (unresolved.length > 0) pendingTokens = [op, ...ids]
        }
      } else if (spec.type === 'custom') {
        const ids = getTokens(spec.key)
        const initialItems = initialCustomValuesByKey?.[spec.key] ?? []
        if (ids.length === 0 && initialItems.length > 0 && persistedFilters === null) {
          value = initialItems
          unresolvedIds = []
        } else {
          const { instant, unresolved } = resolveInstantly(spec, ids)
          value = instant
          unresolvedIds = unresolved
          if (unresolved.length > 0) pendingTokens = ids
        }
      } else {
        const ownTokens = getTokens(spec.key)
        const tokens =
          ownTokens.length === 0 && persistedFilters === null
            ? (initialFilterTokensByKey?.[spec.key] ?? [])
            : ownTokens
        const parsed = tokens.length > 0 ? handler.fromUrl(tokens, spec) : null
        value = parsed ?? handler.defaultValue(spec)
      }
      if (!isAllowedValue(spec, value, pendingTokens, contract)) {
        filterValues[spec.key] = handler.defaultValue(spec)
        continue
      }
      filterValues[spec.key] = value
      if (unresolvedIds !== undefined) customUnresolved[spec.key] = unresolvedIds
      if (pendingTokens !== undefined) pendingFetchParams[spec.key] = pendingTokens
    }

    const pageStr = getParam('page')
    const pageSizeStr = getParam('pageSize')
    return {
      filterValues,
      customUnresolved,
      pendingFetchParams,
      initialPage: pageStr ? Math.max(1, parseInt(pageStr, 10)) : 1,
      initialPageSize: pageSizeStr ? Math.max(1, parseInt(pageSizeStr, 10)) : pageSizeProp,
    }
  })

  const [filterValues, setFilterValues] = useState<FilterValues>(init.filterValues)
  const [pendingFetchParams, setPendingFetchParams] = useState(init.pendingFetchParams)
  const [page, setPage] = useState(init.initialPage)
  const [pageSize, setPageSize] = useState(init.initialPageSize)
  const [data, setData] = useState<T[]>(() => initialData?.items ?? [])
  const [total, setTotal] = useState(() => initialData?.total ?? 0)
  const [loading, setLoading] = useState(() => !initialData)
  const [rowOffset, setRowOffset] = useState(() => (init.initialPage - 1) * init.initialPageSize)

  const [sorting, setSorting] = useState<SortingState>(() => {
    const fromUrl = parseSort(getParam('sort'), contract.sorts)
    return fromUrl.length > 0 ? fromUrl : initialSorting
  })

  const dropInvalidSortParam = useEffectEvent(() => {
    const raw = getParam('sort')
    if (raw && parseSort(raw, contract.sorts).length === 0) setParams({ sort: null })
  })

  useEffect(() => { dropInvalidSortParam() }, [])

  useEffect(() => {
    const pending = Object.entries(init.customUnresolved).filter(([, ids]) => ids.length > 0)
    if (pending.length === 0) return

    let cancelled = false
    Promise.all(
      pending.map(([key, ids]) =>
        (resolvableSpecs.get(key)?.resolveIds?.(ids) ?? Promise.resolve([])).then(
          (items) => [key, items] as const,
        ),
      ),
    )
      .then((results) => {
        if (cancelled) return
        setFilterValues((prev) => {
          const next = { ...prev }
          for (const [key, items] of results) {
            if (resolvableSpecs.get(key)?.type === 'entity') {
              const cur = prev[key] as EntityVal | undefined
              next[key] = { op: cur?.op ?? 'is', items: [...(cur?.items ?? []), ...items] } satisfies EntityVal
            } else {
              next[key] = [...asArray(prev[key]), ...items]
            }
          }
          return next
        })
        setPendingFetchParams({})
      })
      .catch(() => { if (!cancelled) setPendingFetchParams({}) })

    return () => { cancelled = true }
  }, [init, resolvableSpecs])

  const searchSerialized = useMemo(
    () =>
      specs
        .filter((s) => s.type === 'search')
        .map((s) => `${s.key}=${stringValue(filterValues[s.key])}`)
        .sort()
        .join('&'),
    [specs, filterValues],
  )
  const debouncedSearchSerialized = useDebounce(searchSerialized, 300)

  const nonSearchSerialized = useMemo(
    () =>
      specs
        .filter((s) => s.type !== 'search')
        .map((s) => `${s.key}=${urlTokensFor(s, filterValues, pendingFetchParams).join(',')}`)
        .sort()
        .join('&'),
    [specs, filterValues, pendingFetchParams],
  )

  const primarySort = sorting.at(0)
  const sortSerialized = primarySort ? `${primarySort.id}:${primarySort.desc ? 'desc' : 'asc'}` : ''

  const initialFetchParamsRef = useRef<string | null>(
    initialData !== undefined
      ? `${debouncedSearchSerialized}|${nonSearchSerialized}|${page}|${pageSize}|${refreshKey ?? ''}|${instanceKey ?? ''}|${sortSerialized}`
      : null,
  )

  const syncUrlAndStorage = useEffectEvent(() => {
    const updates: Record<string, string | string[] | null> = {}
    const stored: Record<string, string[]> = {}

    for (const spec of specs) {
      const effectiveTokens = urlTokensFor(spec, filterValues, pendingFetchParams)
      updates[spec.key] = effectiveTokens.length > 0 ? effectiveTokens : null
      if (effectiveTokens.length > 0) stored[spec.key] = effectiveTokens
    }
    updates.page = page > 1 ? String(page) : null
    updates.pageSize = pageSize !== pageSizeProp ? String(pageSize) : null

    setParams(updates)

    if (persistFilters) {
      setStored(persistFilters, stored)
    }
  })

  useEffect(() => { syncUrlAndStorage() }, [debouncedSearchSerialized, nonSearchSerialized, page, pageSize])

  const loadPage = useEffectEvent((): (() => void) | undefined => {
    if (initialFetchParamsRef.current !== null) {
      const sig = `${debouncedSearchSerialized}|${nonSearchSerialized}|${page}|${pageSize}|${refreshKey ?? ''}|${instanceKey ?? ''}|${sortSerialized}`
      if (sig === initialFetchParamsRef.current) return undefined
      initialFetchParamsRef.current = null
    }

    const filters: Record<string, string[]> = {}
    for (const spec of specs) {
      const effectiveParams =
        pendingTokensFor(pendingFetchParams, spec.key) ??
        getHandler(spec).getFetchParams(filterValueOf(spec, filterValues), spec)
      if (effectiveParams.length > 0) filters[spec.key] = effectiveParams
    }

    const sortParam = primarySort
      ? { key: primarySort.id, dir: primarySort.desc ? 'desc' as const : 'asc' as const }
      : undefined

    let cancelled = false
    setLoading(true)
    source.fetch({ filters, page, pageSize, sort: sortParam })
      .then(({ items, total: t }) => {
        if (cancelled) return
        setData(items)
        setTotal(t)
        setRowOffset((page - 1) * pageSize)
        onDataChange?.(items, t)
      })
      .catch(ignoreHandledError)
      .finally(() => { if (!cancelled) setLoading(false) })

    return () => { cancelled = true }
  })

  useEffect(() => loadPage(), [debouncedSearchSerialized, nonSearchSerialized, page, pageSize, refreshKey, instanceKey, sortSerialized])

  const handleSortChange = useCallback((newSorting: SortingState) => {
    setSorting(newSorting)
    setPage(1)
  }, [])

  const handleFilterChange = useCallback((key: string, value: unknown) => {
    setPendingFetchParams((prev) => withoutKey(prev, key))
    setFilterValues((prev) => ({ ...prev, [key]: value }))
    setPage(1)
  }, [])

  const handleClearFilters = useCallback(() => {
    setPendingFetchParams({})
    setFilterValues((prev) => {
      const next = { ...prev }
      for (const spec of specs) {
        if (spec.type !== 'search') next[spec.key] = getHandler(spec).defaultValue(spec)
      }
      return next
    })
    setPage(1)
  }, [specs])

  const searchSpecs = useMemo(() => specs.filter((s) => s.type === 'search'), [specs])
  const chipSpecs = useMemo(() => specs.filter((s) => s.type !== 'search'), [specs])

  const hasActiveFilters = useMemo(
    () =>
      chipSpecs.some((spec) => {
        const handler = getHandler(spec)
        return (
          !handler.isEmpty(filterValueOf(spec, filterValues)) ||
          (pendingTokensFor(pendingFetchParams, spec.key)?.length ?? 0) > 0
        )
      }),
    [chipSpecs, filterValues, pendingFetchParams],
  )

  const searchSlot = (title || searchSpecs.length > 0) ? (
    <>
      {title && <span className="shrink-0 font-medium">{title}</span>}
      {searchSpecs.map((spec) => (
        <div key={spec.key} className="relative shrink-0">
          <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search…"
            value={stringValue(filterValues[spec.key])}
            onChange={(e) => { handleFilterChange(spec.key, e.target.value); }}
            className="h-8 pl-7 text-xs focus-visible:ring-offset-0 w-28 sm:w-36"
          />
        </div>
      ))}
    </>
  ) : undefined

  const filtersSlot = chipSpecs.length > 0 ? (
    <FilterChipBar
      specs={chipSpecs}
      values={filterValues}
      onChange={handleFilterChange}
      onClear={handleClearFilters}
      hasActiveFilters={hasActiveFilters}
      compact={compact}
    />
  ) : undefined

  return (
    <DataTable
      tableId={tableId}
      columns={columns}
      data={data}
      loading={loading}
      hideSearch
      searchSlot={searchSlot}
      filtersSlot={filtersSlot}
      serverPagination={{ totalRows: total, page, pageSize, onPageChange: setPage, onPageSizeChange: (s) => { setPageSize(s); setPage(1) } }}
      serverSorting={{ sorting, onSortingChange: handleSortChange }}
      pageSize={pageSize}
      onRowClick={onRowClick}
      getRowClassName={getRowClassName}
      emptyMessage={emptyMessage}
      initialSorting={initialSorting}
      compact={compact}
      pageSizeOptions={pageSizeOptions}
      footerRow={footerRow}
      onFooterRowClick={onFooterRowClick}
      filtersRight={!!title}
      rowOffset={rowOffset}
    />
  )
}
