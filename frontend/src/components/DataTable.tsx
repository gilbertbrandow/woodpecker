import * as React from 'react'
import { useState, useEffect } from 'react'
import {
  useTable,
  stockFeatures,
  flexRender,
  filterFn_includesString,
  createSortedRowModel,
  createFilteredRowModel,
  createPaginatedRowModel,
  type StockFeatures,
  type RowData,
  type ColumnDef,
  type SortingState,
  type ColumnVisibilityState,
} from '@tanstack/react-table'
import { ArrowUp, ArrowDown, ArrowUpDown, Search, Loader2, ChevronLeft, ChevronRight, Columns3, RotateCcw, EyeOff } from 'lucide-react'
import { Input } from './ui/input'
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
  pinEndAt,
  pinnedCell,
  pinOffsetVars,
  type PinnedColumnCount,
} from './ui/table'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from './ui/select'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from './ui/dropdown-menu'
import { cn } from '../lib/utils'
import { useTableUrlSync } from '../hooks/useTableUrlSync'
import { Tooltip, TooltipTrigger, TooltipContent } from './ui/tooltip'
import { rendersContent } from '../lib/reactNode'

declare module '@tanstack/react-table' {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- declaration merging requires the library's type parameter list
  interface TableMeta<TFeatures, TData> {
    rowOffset?: number
  }

  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- declaration merging requires the library's type parameter list
  interface ColumnMeta<TFeatures, TData, TValue> {
    className?: string
    rankDesc?: boolean
    icon?: React.ComponentType<{ className?: string }>
    iconOnly?: boolean
    defaultHidden?: boolean
    pinEnd?: boolean
  }
}


export function col<T extends RowData>(
  def: ColumnDef<StockFeatures, T> & { meta: { icon: React.ComponentType<{ className?: string }> } },
): ColumnDef<StockFeatures, T> {
  return def
}

// Row model factories must be explicitly provided in v9 — stockFeatures only
// registers the feature state/APIs; the pipeline computation lives here.
const _features = {
  ...stockFeatures,
  filteredRowModel: createFilteredRowModel(),
  sortedRowModel: createSortedRowModel(),
  paginatedRowModel: createPaginatedRowModel(),
} as unknown as StockFeatures

const PAGE_SIZE_OPTIONS = [10, 20, 50, 100]

function pageSizeOptions(current: number, custom?: number[]): number[] {
  const base = custom ?? PAGE_SIZE_OPTIONS
  return [...new Set([...base, current])].sort((a, b) => a - b)
}

export interface ServerPagination {
  totalRows: number
  page: number
  pageSize: number
  onPageChange: (page: number) => void
  onPageSizeChange?: (pageSize: number) => void
}

const NO_SORTING: SortingState = []
const DEFAULT_EMPTY_MESSAGE = <span className="text-muted-foreground">No results.</span>

function parseSortParam(sortParam: string | undefined): SortingState {
  if (!sortParam) return []
  const colonIdx = sortParam.lastIndexOf(':')
  if (colonIdx <= 0) return []
  const col = sortParam.slice(0, colonIdx)
  const dir = sortParam.slice(colonIdx + 1)
  if (!col || (dir !== 'asc' && dir !== 'desc')) return []
  return [{ id: col, desc: dir === 'desc' }]
}

function SortIndicator({ sorted }: { sorted: false | 'asc' | 'desc' }): React.ReactElement {
  if (sorted === 'asc') return <ArrowUp className="h-3 w-3" />
  if (sorted === 'desc') return <ArrowDown className="h-3 w-3" />
  return <ArrowUpDown className="h-3 w-3 opacity-40" />
}

function encodeSortParam(sorting: SortingState): string | null {
  const primary = sorting.at(0)
  if (!primary) return null
  return `${primary.id}:${primary.desc ? 'desc' : 'asc'}`
}

interface DataTableProps<T extends RowData> {
  columns: ColumnDef<StockFeatures, T>[]
  data: T[]
  globalFilterPlaceholder?: string
  filtersSlot?: React.ReactNode
  searchSlot?: React.ReactNode
  compact?: boolean
  hideSearch?: boolean
  pageSize?: number
  pageSizeOptions?: number[]
  initialSorting?: SortingState
  onRowClick?: (row: T) => void
  getRowClassName?: (row: T) => string
  emptyMessage?: React.ReactNode
  loading?: boolean
  serverPagination?: ServerPagination
  serverSorting?: {
    sorting: SortingState
    onSortingChange: (s: SortingState) => void
  }
  tableId?: string | false
  footerRow?: React.ReactNode
  onFooterRowClick?: () => void
  filtersRight?: boolean
  rowOffset?: number
  pinnedColumns: PinnedColumnCount
}

export function DataTable<T extends RowData>({
  columns,
  data,
  globalFilterPlaceholder = 'Search…',
  filtersSlot,
  searchSlot,
  compact = false,
  hideSearch = false,
  pageSize = 10,
  pageSizeOptions: pageSizeOptionsProp,
  initialSorting = NO_SORTING,
  onRowClick,
  getRowClassName,
  emptyMessage = DEFAULT_EMPTY_MESSAGE,
  loading = false,
  serverPagination,
  serverSorting,
  tableId,
  footerRow,
  onFooterRowClick,
  filtersRight = false,
  rowOffset = 0,
  pinnedColumns,
}: DataTableProps<T>): React.ReactElement {
  const { getParam, getMultiParam, setParams } = useTableUrlSync(tableId)
  const [theadHeight, setTheadHeight] = useState(0)
  const [pinnedWidths, setPinnedWidths] = useState<number[]>([])
  const measureThead = React.useCallback((el: HTMLTableSectionElement | null) => {
    if (!el) return undefined
    const update = (): void => {
      setTheadHeight(el.offsetHeight)
      const widths = [...(el.rows.item(0)?.cells ?? [])].slice(0, pinnedColumns - 1).map((cell) => cell.offsetWidth)
      setPinnedWidths((prev) => (prev.length === widths.length && prev.every((w, i) => w === widths[i]) ? prev : widths))
    }
    const observer = new ResizeObserver(update)
    const observeCells = (): void => {
      observer.disconnect()
      observer.observe(el)
      for (const cell of el.rows.item(0)?.cells ?? []) observer.observe(cell)
      update()
    }
    observeCells()
    const cellChanges = new MutationObserver(observeCells)
    cellChanges.observe(el, { childList: true, subtree: true })
    return () => {
      cellChanges.disconnect()
      observer.disconnect()
    }
  }, [pinnedColumns])

  const [internalSorting, setInternalSorting] = useState<SortingState>(() => {
    if (serverSorting) return initialSorting
    const fromUrl = parseSortParam(getParam('sort'))
    return fromUrl.length > 0 ? fromUrl : initialSorting
  })

  const sorting = serverSorting ? serverSorting.sorting : internalSorting

  const [globalFilter, setGlobalFilter] = useState<string>(() => getParam('q') ?? '')

  const [columnVisibility, setColumnVisibility] = useState<ColumnVisibilityState>(() => {
    const hidden = getMultiParam('hidden')
    const init: ColumnVisibilityState = {}
    // meta.defaultHidden columns start hidden unless URL overrides them visible
    for (const col of columns) {
      if (col.id && (col.meta)?.defaultHidden) {
        init[col.id] = false
      }
    }
    hidden.forEach((id) => { init[id] = false })
    return init
  })

  const [urlPageIndex] = useState(() => {
    const p = getParam('page')
    if (!p) return 0
    const n = parseInt(p, 10)
    return Number.isInteger(n) && n >= 1 ? n - 1 : 0
  })

  const table = useTable({
    features: _features,
    data,
    columns,
    state: {
      sorting,
      globalFilter,
      columnVisibility,
    },
    onColumnVisibilityChange: setColumnVisibility,
    onSortingChange: (updater) => {
      const next = typeof updater === 'function' ? updater(sorting) : updater
      if (serverSorting) {
        serverSorting.onSortingChange(next)
      } else {
        setInternalSorting(next)
        table.setPageIndex(0)
      }
      setParams({ sort: encodeSortParam(next), page: null })
    },
    onGlobalFilterChange: (value: string) => {
      setGlobalFilter(value)
      table.setPageIndex(0)
    },
    globalFilterFn: filterFn_includesString,
    manualSorting: !!serverSorting,
    manualPagination: !!serverPagination,
    meta: { rowOffset },
    initialState: {
      pagination: { pageIndex: serverPagination ? 0 : urlPageIndex, pageSize },
      sorting: initialSorting,
    },
  })

  const syncHiddenParam = React.useEffectEvent((visibility: ColumnVisibilityState): void => {
    const hidden = Object.entries(visibility)
      .filter(([, v]) => !v)
      .map(([id]) => id)
    setParams({ hidden: hidden.length > 0 ? hidden : null })
  })

  useEffect(() => {
    syncHiddenParam(columnVisibility)
  }, [columnVisibility])

  const { pageIndex } = table.state.pagination
  const totalFiltered = table.getFilteredRowModel().rows.length
  const pageRows = table.getRowModel().rows
  const start = totalFiltered === 0 ? 0 : pageIndex * pageSize + 1
  const end = Math.min(pageIndex * pageSize + pageRows.length, totalFiltered)

  return (
    <div className="flex flex-col gap-3">
      {(!hideSearch || rendersContent(searchSlot) || rendersContent(filtersSlot)) && (
        <div className="flex items-center gap-2">
          {!hideSearch && (
            <div className="relative shrink-0">
              <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                placeholder={globalFilterPlaceholder}
                value={globalFilter}
                onChange={(e) => {
                  const val = e.target.value
                  setGlobalFilter(val)
                  table.setPageIndex(0)
                  setParams({ q: val || null, page: null })
                }}
                className="h-8 pl-7 text-xs focus-visible:ring-offset-0 w-28 sm:w-36"
              />
            </div>
          )}
          {searchSlot}
          <div className={`flex min-w-0 items-center gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden [&>*]:shrink-0 ${filtersRight ? 'ml-auto' : 'flex-1'}`}>
          {filtersSlot}
          {(() => {
            const hideableCols = table.getAllColumns().filter((c) => {
              if (!c.getCanHide()) return false
              return !!(c.columnDef.meta)?.icon
            })
            if (hideableCols.length === 0) return null
            return (
              <div className="ml-auto flex items-center gap-2">
                {hideableCols.length > 0 && (() => {
                  const deviatingCount = hideableCols.filter((c) => {
                    const defaultHidden = !!(c.columnDef.meta)?.defaultHidden
                    return c.getIsVisible() === defaultHidden
                  }).length
                  return (
                  <DropdownMenu>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <DropdownMenuTrigger asChild>
                          <button
                            type="button"
                            className={cn(
                              'flex h-8 items-center gap-1.5 rounded-md border text-xs transition-colors hover:bg-accent hover:text-foreground',
                              compact ? 'px-2' : 'px-2.5',
                              deviatingCount > 0
                                ? 'border-foreground/25 text-foreground'
                                : 'border-input text-muted-foreground',
                            )}
                          >
                            <Columns3 className="h-3 w-3" />
                            {!compact && 'Columns'}
                            {deviatingCount > 0 && (
                              <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-medium leading-none text-primary-foreground tabular-nums">
                                {deviatingCount}
                              </span>
                            )}
                          </button>
                        </DropdownMenuTrigger>
                      </TooltipTrigger>
                      {compact && <TooltipContent>Columns</TooltipContent>}
                    </Tooltip>
                    <DropdownMenuContent align="end" className="min-w-40 w-max">
                      {hideableCols.map((col) => {
                        const header = col.columnDef.header
                        const label = typeof header === 'string' && header.trim()
                          ? header
                          : col.id.charAt(0).toUpperCase() + col.id.slice(1)
                        const colMeta = col.columnDef.meta
                        const ColIcon = colMeta?.icon
                        const isDefaultHidden = !!colMeta?.defaultHidden
                        return (
                          <DropdownMenuCheckboxItem
                            key={col.id}
                            checked={col.getIsVisible()}
                            onCheckedChange={(val) => { col.toggleVisibility(val); }}
                            onSelect={(e) => { e.preventDefault(); }}
                            className="text-xs"
                          >
                            {ColIcon && <ColIcon className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />}
                            {label}
                            {isDefaultHidden && (
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <EyeOff className="ml-auto h-3 w-3 shrink-0 text-muted-foreground/60" />
                                </TooltipTrigger>
                                <TooltipContent side="right">Hidden by default</TooltipContent>
                              </Tooltip>
                            )}
                          </DropdownMenuCheckboxItem>
                        )
                      })}
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        onClick={() => {
                          const defaultState: ColumnVisibilityState = {}
                          for (const c of hideableCols) {
                            if ((c.columnDef.meta)?.defaultHidden) {
                              defaultState[c.id] = false
                            }
                          }
                          table.setColumnVisibility(defaultState)
                        }}
                        className="text-xs"
                      >
                        <RotateCcw className="mr-2 h-3 w-3" />
                        Reset
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                  )
                })()}
              </div>
            )
          })()}
          </div>
        </div>
      )}

      {table.getVisibleLeafColumns().length === 0 ? (
        <div className="flex items-center justify-center rounded-md border py-8 text-sm text-muted-foreground">
          No columns selected
        </div>
      ) : null}
      <div className={table.getVisibleLeafColumns().length === 0 ? 'hidden' : 'relative overflow-hidden rounded-md border'}>
        <Table
          className="min-w-max"
          // eslint-disable-next-line woodpecker/no-style-prop -- the pinned columns' offsets come from their measured widths
          style={pinOffsetVars(pinnedWidths)}
        >
          <TableHeader ref={measureThead}>
            {table.getHeaderGroups().map((hg) => (
              <TableRow key={hg.id}>
                {hg.headers.map((h, headerIndex) => {
                  const pin = pinnedCell(headerIndex, pinnedColumns, pinEndAt(hg.headers.map((header) => header.column), headerIndex))
                  const canSort = h.column.getCanSort()
                  const sorted = h.column.getIsSorted()
                  const colMeta = h.column.columnDef.meta
                  const HeaderIcon = colMeta?.icon
                  const renderedHeader = flexRender(h.column.columnDef.header, h.getContext())
                  let headerNode: React.ReactNode = renderedHeader
                  if (HeaderIcon && colMeta.iconOnly) {
                    headerNode = (
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <span className="inline-flex"><HeaderIcon className="h-3.5 w-3.5" /></span>
                        </TooltipTrigger>
                        <TooltipContent>{renderedHeader}</TooltipContent>
                      </Tooltip>
                    )
                  } else if (HeaderIcon) {
                    headerNode = (
                      <span className="inline-flex items-center gap-1.5">
                        <HeaderIcon className="h-3.5 w-3.5" />
                        {renderedHeader}
                      </span>
                    )
                  }
                  return (
                    <TableHead key={h.id} {...pin} className={cn('whitespace-nowrap', pin.className, colMeta?.className)}>
                      {!h.isPlaceholder && canSort && (
                        <button
                          type="button"
                          onClick={h.column.getToggleSortingHandler()}
                          className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
                        >
                          {headerNode}
                          <SortIndicator sorted={sorted} />
                        </button>
                      )}
                      {!h.isPlaceholder && !canSort && headerNode}
                    </TableHead>
                  )
                })}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {loading && pageRows.length === 0 && (
              <TableRow>
                <TableCell colSpan={columns.length} className="h-10">
                  <div className="sticky left-1/2 w-fit -translate-x-1/2">
                    <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
                  </div>
                </TableCell>
              </TableRow>
            )}
            {!loading && pageRows.length === 0 && !rendersContent(footerRow) && (
              <TableRow>
                <TableCell
                  colSpan={columns.length}
                  className="py-8 text-center text-sm text-muted-foreground"
                >
                  {emptyMessage}
                </TableCell>
              </TableRow>
            )}
            {pageRows.map((row) => (
              <TableRow
                key={row.id}
                className={[
                  onRowClick ? 'cursor-pointer' : '',
                  getRowClassName ? getRowClassName(row.original) : '',
                ].filter(Boolean).join(' ') || undefined}
                onClick={onRowClick ? () => { onRowClick(row.original); } : undefined}
              >
                {row.getVisibleCells().map((cell, cellIndex, cells) => {
                  const pin = pinnedCell(cellIndex, pinnedColumns, pinEndAt(cells.map((c) => c.column), cellIndex))
                  return (
                    <TableCell key={cell.id} {...pin} className={cn('whitespace-nowrap', pin.className, (cell.column.columnDef.meta)?.className)}>
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </TableCell>
                  )
                })}
              </TableRow>
            ))}
            {!loading && rendersContent(footerRow) && (
              <TableRow
                className={onFooterRowClick ? 'cursor-pointer' : 'hover:bg-transparent'}
                onClick={onFooterRowClick}
                role={onFooterRowClick ? 'button' : undefined}
                tabIndex={onFooterRowClick ? 0 : undefined}
                onKeyDown={onFooterRowClick ? (e) => {
                  if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onFooterRowClick() }
                } : undefined}
              >
                <TableCell colSpan={columns.length} className="py-2">
                  {footerRow}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
        {loading && pageRows.length > 0 && (
          <div
            className="absolute inset-x-0 bottom-0 flex items-center rounded-b-md backdrop-blur-[2px] bg-background/40"
            // eslint-disable-next-line woodpecker/no-style-prop -- offset equals the measured header height, known only at runtime
            style={{ top: theadHeight }}
          >
            <div className="sticky left-1/2 -translate-x-1/2">
              <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
            </div>
          </div>
        )}
      </div>

      {serverPagination ? (
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <div className="flex items-center gap-1.5">
            <Select
              value={String(serverPagination.pageSize)}
              onValueChange={(v) => serverPagination.onPageSizeChange?.(Number(v))}
            >
              <SelectTrigger className="h-7 w-auto px-2 text-xs [&>span]:overflow-visible">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {pageSizeOptions(serverPagination.pageSize, pageSizeOptionsProp).map((s) => (
                  <SelectItem key={s} value={String(s)} className="text-xs">{s}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <span className="hidden sm:inline">/ Page</span>
          </div>
          {!compact && (
            <span className="hidden sm:inline tabular-nums">
              {serverPagination.totalRows === 0
                ? 'No results'
                : `Showing ${(serverPagination.page - 1) * serverPagination.pageSize + 1}–${Math.min(serverPagination.page * serverPagination.pageSize, serverPagination.totalRows)} of ${serverPagination.totalRows}`}
            </span>
          )}
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => { serverPagination.onPageChange(serverPagination.page - 1); }}
              disabled={serverPagination.page <= 1 || loading}
              className="flex items-center gap-0.5 transition-colors hover:text-foreground disabled:pointer-events-none disabled:opacity-40"
            >
              <ChevronLeft className="h-3 w-3" />
              Prev
            </button>
            <span className="tabular-nums">
              {serverPagination.page} / {Math.max(1, Math.ceil(serverPagination.totalRows / serverPagination.pageSize))}
            </span>
            <button
              type="button"
              onClick={() => { serverPagination.onPageChange(serverPagination.page + 1); }}
              disabled={serverPagination.page * serverPagination.pageSize >= serverPagination.totalRows || loading}
              className="flex items-center gap-0.5 transition-colors hover:text-foreground disabled:pointer-events-none disabled:opacity-40"
            >
              Next
              <ChevronRight className="h-3 w-3" />
            </button>
          </div>
        </div>
      ) : (
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <div className="flex items-center gap-1.5">
            <Select
              value={String(table.state.pagination.pageSize)}
              onValueChange={(v) => {
                table.setPageSize(Number(v))
                table.setPageIndex(0)
                setParams({ page: null })
              }}
            >
              <SelectTrigger className="h-7 w-auto px-2 text-xs [&>span]:overflow-visible">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {pageSizeOptions(table.state.pagination.pageSize, pageSizeOptionsProp).map((s) => (
                  <SelectItem key={s} value={String(s)} className="text-xs">{s}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <span className="hidden sm:inline">/ Page</span>
          </div>
          <span className="hidden sm:inline tabular-nums">
            {totalFiltered === 0
              ? 'No results'
              : `Showing ${start}–${end} of ${totalFiltered}`}
          </span>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => {
                table.previousPage()
                setParams({ page: pageIndex <= 1 ? null : String(pageIndex) })
              }}
              disabled={!table.getCanPreviousPage()}
              className="flex items-center gap-0.5 transition-colors hover:text-foreground disabled:pointer-events-none disabled:opacity-40"
            >
              <ChevronLeft className="h-3 w-3" />
              Prev
            </button>
            <span className="tabular-nums">
              {pageIndex + 1} / {Math.max(table.getPageCount(), 1)}
            </span>
            <button
              type="button"
              onClick={() => {
                table.nextPage()
                setParams({ page: String(pageIndex + 2) })
              }}
              disabled={!table.getCanNextPage()}
              className="flex items-center gap-0.5 transition-colors hover:text-foreground disabled:pointer-events-none disabled:opacity-40"
            >
              Next
              <ChevronRight className="h-3 w-3" />
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
