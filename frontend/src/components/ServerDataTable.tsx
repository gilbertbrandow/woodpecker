import * as React from 'react'
import { useState, useEffect, useRef, useMemo, useCallback } from 'react'
import { type ColumnDef, type SortingState, type StockFeatures, type RowData } from '@tanstack/react-table'
import { Search } from 'lucide-react'
import { DataTable } from './DataTable'
import { FilterChipBar } from './FilterChipBar'
import { Input } from './ui/input'
import { useTableUrlSync } from '../hooks/useTableUrlSync'
import { useDebounce } from '../hooks/useDebounce'
import { getHandler } from './filters'
import type { FilterValues } from './filters'
import { getStored, setStored } from '../lib/storage'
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
  return { ...def, enableHiding: false } as ServerColumn<T>
}

function columnId(column: object): string | undefined {
  const c = column as { id?: unknown; accessorKey?: unknown }
  if (typeof c.id === 'string') return c.id
  if (typeof c.accessorKey === 'string') return c.accessorKey
  return undefined
}

function toRuntimeSpec(spec: object, contract: TableContract): FilterSpec {
  const runtime = { ...spec } as FilterSpec & { options?: unknown }
  if (runtime.type === 'search') return runtime
  const declared = contract.filters[runtime.key]
  if (!declared) throw new Error(`${contract.name}: filter ${runtime.key} is not declared in its TableContract`)
  const withOps = { ...runtime, allowedOps: declared.ops } as FilterSpec & { options?: unknown; nullable?: boolean }
  if (withOps.type !== 'custom') withOps.nullable = declared.ops.includes('set')
  if (withOps.type === 'multi' && withOps.options && !Array.isArray(withOps.options)) {
    const labels = withOps.options as Record<string, { label: string; icon: React.ReactNode }>
    return { ...withOps, options: Object.entries(labels).map(([value, o]) => ({ value, ...o })) } as FilterSpec
  }
  return withOps as FilterSpec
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
  const declared = contract.filters[spec.key]
  if (!declared) return false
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

export type FetchParams = TableFetchParams

export type ServerDataTableProps<C extends TableContract, T extends RowData> = {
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

  // Specs are captured once at mount. Callers must pass a stable array (defined outside render
  // or wrapped in useMemo). Mutating specs after mount is not supported.
  const specsRef = useRef<FilterSpec[]>((filtersProp ?? []).map((spec) => toRuntimeSpec(spec, contract)))
  const specs = specsRef.current
  const specMapRef = useRef(
    Object.fromEntries(
      specs
        .filter((s): s is CustomFilterSpec<unknown> | EntityFilterSpec<unknown> => s.type === 'custom' || s.type === 'entity')
        .map((s) => [s.key, s]),
    ),
  )

  // fetchData and onDataChange are always-current refs — their identity never enters any
  // effect dependency array, so changing closures won't trigger spurious re-fetches.
  const fetchDataRef = useRef(source.fetch)
  fetchDataRef.current = source.fetch
  const onDataChangeRef = useRef(onDataChange)
  onDataChangeRef.current = onDataChange

  // ---------------------------------------------------------------------------
  // Synchronous URL → state initialisation (runs once during first render)
  // ---------------------------------------------------------------------------
  type InitData = {
    filterValues: FilterValues
    customUnresolved: Record<string, string[]>
    // Raw stored tokens for entity/custom keys that have unresolved IDs. Used as fetch-param
    // fallback during hydration so the initial fetch can run in parallel with ID resolution.
    pendingFetchParams: Record<string, string[]>
    initialPage: number
    initialPageSize: number
  }

  const initRef = useRef<InitData | null>(null)
  if (!initRef.current) {
    const filterValues: FilterValues = {}
    const customUnresolved: Record<string, string[]> = {}
    const pendingFetchParams: Record<string, string[]> = {}

    // URL params take priority; stored values fill in what the URL doesn't carry.
    const persistedFilters = persistFilters
      ? getStored<Record<string, string[]>>(persistFilters)
      : null
    const getTokens = (key: string): string[] => {
      const urlTokens = getMultiParam(key)
      if (urlTokens.length > 0) return urlTokens
      return persistedFilters?.[key] ?? []
    }

    for (const spec of specs) {
      const handler = getHandler(spec)
      if (spec.type === 'search') {
        const raw = getParam(spec.key) ?? persistedFilters?.[spec.key]?.[0]
        filterValues[spec.key] = raw ? handler.fromUrl([raw], spec) : handler.defaultValue(spec)
      } else if (spec.type === 'entity') {
        const s = spec as EntityFilterSpec<unknown>
        const tokens = getTokens(spec.key)
        const op = tokens[0] === 'is' || tokens[0] === 'is_not' ? (tokens[0] as 'is' | 'is_not') : 'is'
        const ids = op === tokens[0] ? tokens.slice(1) : tokens
        // Only fall back to initialCustomValues when there is no persisted state at all.
        // An empty persistedFilters ({}) means the user explicitly cleared all filters.
        if (ids.length === 0 && initialCustomValuesByKey?.[spec.key]?.length && persistedFilters === null) {
          filterValues[spec.key] = { op: 'is', items: initialCustomValuesByKey?.[spec.key] ?? [] } satisfies EntityVal
          customUnresolved[spec.key] = []
        } else {
          const instant: unknown[] = []
          const unresolved: string[] = []
          for (const id of ids) {
            const item = s.resolveInstant?.(id) ?? null
            if (item !== null) instant.push(item)
            else unresolved.push(id)
          }
          filterValues[spec.key] = { op, items: instant, pendingCount: unresolved.length || undefined } satisfies EntityVal
          customUnresolved[spec.key] = unresolved
          if (unresolved.length > 0) pendingFetchParams[spec.key] = [op, ...ids]
        }
      } else if (spec.type === 'custom') {
        const s = spec as CustomFilterSpec<unknown>
        const ids = getTokens(spec.key)
        if (ids.length === 0 && initialCustomValuesByKey?.[spec.key]?.length && persistedFilters === null) {
          filterValues[spec.key] = initialCustomValuesByKey?.[spec.key] ?? []
          customUnresolved[spec.key] = []
        } else {
          const instant: unknown[] = []
          const unresolved: string[] = []
          for (const id of ids) {
            const item = s.resolveInstant?.(id) ?? null
            if (item !== null) instant.push(item)
            else unresolved.push(id)
          }
          filterValues[spec.key] = instant
          customUnresolved[spec.key] = unresolved
          if (unresolved.length > 0) pendingFetchParams[spec.key] = ids
        }
      } else {
        const ownTokens = getTokens(spec.key)
        const tokens =
          ownTokens.length === 0 && persistedFilters === null
            ? (initialFilterTokensByKey?.[spec.key] ?? [])
            : ownTokens
        const val = tokens.length > 0 ? handler.fromUrl(tokens, spec) : null
        filterValues[spec.key] = val ?? handler.defaultValue(spec)
      }
      if (!isAllowedValue(spec, filterValues[spec.key], pendingFetchParams[spec.key], contract)) {
        filterValues[spec.key] = handler.defaultValue(spec)
        delete customUnresolved[spec.key]
        delete pendingFetchParams[spec.key]
      }
    }

    const pageStr = getParam('page')
    const pageSizeStr = getParam('pageSize')
    initRef.current = {
      filterValues,
      customUnresolved,
      pendingFetchParams,
      initialPage: pageStr ? Math.max(1, parseInt(pageStr, 10)) : 1,
      initialPageSize: pageSizeStr ? Math.max(1, parseInt(pageSizeStr, 10)) : pageSizeProp,
    }
  }

  // ---------------------------------------------------------------------------
  // Filter state — single dict for all filter types
  // ---------------------------------------------------------------------------
  const [filterValues, setFilterValues] = useState<FilterValues>(initRef.current.filterValues)
  // Raw stored tokens for entity/custom keys still being hydrated. Cleared when hydration
  // completes. Used as fallback in fetch params and serialization so the initial fetch can
  // run immediately without waiting for display-name resolution.
  const pendingFetchParamsRef = useRef(initRef.current.pendingFetchParams)
  const [page, setPage] = useState(initRef.current.initialPage)
  const [pageSize, setPageSize] = useState(initRef.current.initialPageSize)
  const [data, setData] = useState<T[]>(() => initialData?.items ?? [])
  const [total, setTotal] = useState(() => initialData?.total ?? 0)
  const [loading, setLoading] = useState(() => !initialData)

  // Server-side sort state — initialised from URL if present
  const [sorting, setSorting] = useState<SortingState>(() => {
    const fromUrl = parseSort(getParam('sort'), contract.sorts)
    return fromUrl.length > 0 ? fromUrl : initialSorting
  })

  useEffect(() => {
    const raw = getParam('sort')
    if (raw && parseSort(raw, contract.sorts).length === 0) setParams({ sort: null })
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // ---------------------------------------------------------------------------
  // Async hydration for custom filters whose URL IDs weren't in memory
  // ---------------------------------------------------------------------------
  useEffect(() => {
    const { customUnresolved } = initRef.current!
    const pending = Object.entries(customUnresolved).filter(([, ids]) => ids.length > 0)
    if (pending.length === 0) return

    let cancelled = false
    Promise.all(
      pending.map(([key, ids]) =>
        (specMapRef.current[key]?.resolveIds?.(ids) ?? Promise.resolve([])).then(
          (items) => [key, items] as const,
        ),
      ),
    )
      .then((results) => {
        if (cancelled) return
        setFilterValues((prev) => {
          const next = { ...prev }
          for (const [key, items] of results) {
            if (specMapRef.current[key]?.type === 'entity') {
              const cur = prev[key] as EntityVal | undefined
              next[key] = { op: cur?.op ?? 'is', items: [...(cur?.items ?? []), ...items] } satisfies EntityVal
            } else {
              next[key] = [...((prev[key] as unknown[]) ?? []), ...items]
            }
          }
          return next
        })
      })
      .catch(() => {})
      .finally(() => { pendingFetchParamsRef.current = {} })

    return () => { cancelled = true }
  }, []) // mount-only — initRef captures everything needed at construction time

  // ---------------------------------------------------------------------------
  // Stable serialisations used as effect dependencies
  // ---------------------------------------------------------------------------
  const searchSerialized = useMemo(
    () =>
      specs
        .filter((s) => s.type === 'search')
        .map((s) => `${s.key}=${(filterValues[s.key] as string) ?? ''}`)
        .sort()
        .join('&'),
    [filterValues], // specs is stable
  )
  // Debounce search: URL and fetch are both delayed while the user is typing.
  const debouncedSearchSerialized = useDebounce(searchSerialized, 300)

  const nonSearchSerialized = useMemo(
    () =>
      specs
        .filter((s) => s.type !== 'search')
        .map((s) => {
          const handler = getHandler(s)
          const val = filterValues[s.key] ?? handler.defaultValue(s)
          const tokens = handler.toUrl(val, s)
          // Prefer pending tokens over partially-resolved tokens so the serialized value is
          // stable across hydration: raw stored IDs and resolved-item IDs serialize identically,
          // and this avoids a double-fetch when some IDs resolve instantly and others don't.
          const effectiveTokens = pendingFetchParamsRef.current[s.key] ?? tokens
          return `${s.key}=${effectiveTokens.join(',')}`
        })
        .sort()
        .join('&'),
    [filterValues], // specs and pendingFetchParamsRef are stable refs
  )

  const sortSerialized = sorting[0]
    ? `${sorting[0].id}:${sorting[0].desc ? 'desc' : 'asc'}`
    : ''

  // When initialData is provided we skip the first fetch — the data is already loaded.
  const initialFetchParamsRef = useRef<string | null>(
    initialData !== undefined
      ? `${debouncedSearchSerialized}|${nonSearchSerialized}|${page}|${pageSize}|${refreshKey ?? ''}|${instanceKey ?? ''}|${sortSerialized}`
      : null,
  )

  // ---------------------------------------------------------------------------
  // URL sync: write all current filter values + page to URL params.
  // Fires when any serialised snapshot changes (including after search debounce).
  // ---------------------------------------------------------------------------
  useEffect(() => {
    const updates: Record<string, string | string[] | null> = {}
    const stored: Record<string, string[]> = {}

    for (const spec of specs) {
      const handler = getHandler(spec)
      const val = filterValues[spec.key] ?? handler.defaultValue(spec)
      const tokens = handler.toUrl(val, spec)
      // Prefer pending tokens: ensures URL and storage are correct during hydration even
      // when only some IDs resolved instantly (pending always has the full original set).
      const effectiveTokens = pendingFetchParamsRef.current[spec.key] ?? tokens
      updates[spec.key] = effectiveTokens.length > 0 ? effectiveTokens : null
      if (effectiveTokens.length > 0) stored[spec.key] = effectiveTokens
    }
    updates.page = page > 1 ? String(page) : null
    updates.pageSize = pageSize !== pageSizeProp ? String(pageSize) : null

    setParams(updates)

    // Always write to storage (even when empty) so an explicit "clear all filters" is
    // persisted as {} and distinguishable from "never set" (null) on the next mount.
    if (persistFilters) {
      setStored(persistFilters, stored)
    }
  }, [debouncedSearchSerialized, nonSearchSerialized, page, pageSize]) // eslint-disable-line react-hooks/exhaustive-deps

  // ---------------------------------------------------------------------------
  // Fetch: called when settled filter params, page, sort, or refreshKey change.
  // Runs immediately on mount — pending fetch params supply correct IDs for any keys
  // still being hydrated, so hydration and fetch happen in parallel.
  // ---------------------------------------------------------------------------
  useEffect(() => {
    if (initialFetchParamsRef.current !== null) {
      const sig = `${debouncedSearchSerialized}|${nonSearchSerialized}|${page}|${pageSize}|${refreshKey ?? ''}|${instanceKey ?? ''}|${sortSerialized}`
      if (sig === initialFetchParamsRef.current) return
      initialFetchParamsRef.current = null
    }

    const filters: Record<string, string[]> = {}
    for (const spec of specs) {
      const handler = getHandler(spec)
      const val = filterValues[spec.key] ?? handler.defaultValue(spec)
      const params = handler.getFetchParams(val, spec)
      // Prefer pending raw tokens: ensures the backend always receives the full original ID
      // set during hydration, even when some IDs resolved instantly (giving non-empty params).
      const effectiveParams = pendingFetchParamsRef.current[spec.key] ?? params
      if (effectiveParams.length > 0) filters[spec.key] = effectiveParams
    }

    const sortParam = sorting[0]
      ? { key: sorting[0].id, dir: sorting[0].desc ? 'desc' as const : 'asc' as const }
      : undefined

    let cancelled = false
    setLoading(true)
    fetchDataRef.current({ filters, page, pageSize, sort: sortParam })
      .then(({ items, total: t }) => {
        if (cancelled) return
        setData(items)
        setTotal(t)
        onDataChangeRef.current?.(items, t)
      })
      .catch(() => {})
      .finally(() => { if (!cancelled) setLoading(false) })

    return () => { cancelled = true }
  }, [debouncedSearchSerialized, nonSearchSerialized, page, pageSize, refreshKey, instanceKey, sortSerialized]) // eslint-disable-line react-hooks/exhaustive-deps

  // ---------------------------------------------------------------------------
  // Filter change handlers
  // ---------------------------------------------------------------------------
  const handleSortChange = useCallback((newSorting: SortingState) => {
    setSorting(newSorting)
    setPage(1)
  }, [])

  const handleFilterChange = useCallback((key: string, value: unknown) => {
    // Clear pending for this key so the user's new selection isn't overridden by stale
    // hydration tokens if hydration hasn't completed yet.
    delete pendingFetchParamsRef.current[key]
    setFilterValues((prev) => ({ ...prev, [key]: value }))
    setPage(1)
  }, [])

  const handleClearFilters = useCallback(() => {
    pendingFetchParamsRef.current = {}
    setFilterValues((prev) => {
      const next = { ...prev }
      for (const spec of specsRef.current) {
        if (spec.type !== 'search') next[spec.key] = getHandler(spec).defaultValue(spec)
      }
      return next
    })
    setPage(1)
  }, [])

  const searchSpecs = specs.filter((s) => s.type === 'search')
  const chipSpecs = specs.filter((s) => s.type !== 'search')

  const hasActiveFilters = useMemo(
    () =>
      chipSpecs.some((spec) => {
        const handler = getHandler(spec)
        // Also check pending params: an entity being hydrated has items:[] (isEmpty → true)
        // but is still an active filter and should show the clear-all button.
        return (
          !handler.isEmpty(filterValues[spec.key] ?? handler.defaultValue(spec)) ||
          (pendingFetchParamsRef.current[spec.key]?.length ?? 0) > 0
        )
      }),
    [filterValues], // specs, chipSpecs, and pendingFetchParamsRef are stable refs
  )

  const searchSlot = (title || searchSpecs.length > 0) ? (
    <>
      {title && <span className="shrink-0 font-medium">{title}</span>}
      {searchSpecs.map((spec) => (
        <div key={spec.key} className="relative shrink-0">
          <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search…"
            value={(filterValues[spec.key] as string) ?? ''}
            onChange={(e) => handleFilterChange(spec.key, e.target.value)}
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
    />
  )
}
