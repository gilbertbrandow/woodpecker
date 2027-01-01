import type * as React from 'react'
import { useState, useEffect } from 'react'
import {
  useTable,
  stockFeatures,
  flexRender,
  createSortedRowModel,
  createPaginatedRowModel,
  type StockFeatures,
  type ColumnDef,
  type SortingState,
  type Column,
  type RowSelectionState,
} from '@tanstack/react-table'
import { ChevronUp, ChevronDown, ChevronsUpDown, Trash2, Loader2, ExternalLink } from 'lucide-react'
import { api, type TrainingItemRow, type SortColumn, type SortOrder } from '../../lib/api'
import { toast } from '../../lib/toast'
import { cn } from '../../lib/utils'
import { Tooltip, TooltipTrigger, TooltipContent, TooltipProvider } from '../ui/tooltip'
import { Button } from '../ui/button'
import { Badge } from '../ui/badge'
import { Checkbox } from '../ui/checkbox'
import { TrainingItemTypeBadge } from '../TrainingItemTypeBadge'
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
  pinEndAt,
  pinnedCell,
} from '../ui/table'
import { ignoreHandledError } from '../../lib/noop'

const UNDO_TOAST_DURATION_MS = 8000

const PINNED_COLUMNS = 1

const _features = {
  ...stockFeatures,
  sortedRowModel: createSortedRowModel(),
  paginatedRowModel: createPaginatedRowModel(),
} as unknown as StockFeatures

interface ColMeta { className?: string; pinEnd?: boolean }

const OPENING_MAX_CHARS = 18

interface PuzzleTableProps {
  subsetId: number
  locked: boolean
  onTotalChange: (n: number) => void
}

function SortHeader({
  column,
  label,
}: {
  column: Column<StockFeatures, TrainingItemRow>
  label: string
}): React.ReactElement {
  const sorted = column.getIsSorted()
  return (
    <button
      type="button"
      className="flex items-center gap-1 hover:text-foreground"
      onClick={() => { column.toggleSorting(sorted === 'asc'); }}
    >
      {label}
      <SortIndicator sorted={sorted} />
    </button>
  )
}

function LabelBadges({ items }: { items: { name: string; displayName?: string | null }[] }): React.ReactElement {
  const shown = items.slice(0, 2)
  const extra = items.length - 2
  return (
    <div className="flex flex-wrap gap-1">
      {shown.map((t) => (
        <Badge key={t.name} variant="outline" className="text-xs font-normal">
          {t.displayName ?? t.name}
        </Badge>
      ))}
      {extra > 0 && (
        <Badge variant="outline" className="text-xs font-normal">
          +{extra}
        </Badge>
      )}
    </div>
  )
}

function OpeningCell({ row }: { row: TrainingItemRow }): React.ReactElement {
  const opening = row.opening

  if (!opening) return <span className="text-muted-foreground">—</span>

  const label =
    opening.displayName.length > OPENING_MAX_CHARS
      ? opening.displayName.slice(0, OPENING_MAX_CHARS - 1) + '…'
      : opening.displayName

  return (
    <Tooltip delayDuration={200}>
      <TooltipTrigger asChild>
        <span className="cursor-default text-xs text-muted-foreground">{label}</span>
      </TooltipTrigger>
      <TooltipContent>
        <span className="font-mono mr-1.5">{opening.eco}</span>{opening.displayName}
      </TooltipContent>
    </Tooltip>
  )
}

function SortIndicator({ sorted }: { sorted: false | 'asc' | 'desc' }): React.ReactElement {
  if (sorted === 'asc') return <ChevronUp className="h-3.5 w-3.5" />
  if (sorted === 'desc') return <ChevronDown className="h-3.5 w-3.5" />
  return <ChevronsUpDown className="h-3.5 w-3.5 opacity-40" />
}

function RatingOrDifficultyCell({ row }: { row: TrainingItemRow }): React.ReactElement {
  if (row.sourceType === 'LICHESS_TACTIC') return <span className="tabular-nums">{row.rating}</span>
  if (row.sourceType === 'DECOY') return <span className="text-muted-foreground">—</span>
  if (row.difficultyMinRating !== null && row.difficultyMaxRating !== null) {
    return <span className="tabular-nums">{row.difficultyMinRating}–{row.difficultyMaxRating}</span>
  }
  return <span className="text-sm">{row.difficultyLabel}</span>
}

function toSortParams(sorting: SortingState): { sort?: SortColumn; order?: SortOrder } {
  const first = sorting.at(0)
  if (!first) return {}
  const colMap: Partial<Record<string, SortColumn>> = {
    nbPlays: 'nb_plays',
    ratingOrDifficulty: 'rating',
  }
  const col = colMap[first.id] ?? (first.id as SortColumn)
  return { sort: col, order: first.desc ? 'desc' : 'asc' }
}

export function PuzzleTable({ subsetId, locked, onTotalChange }: PuzzleTableProps): React.ReactElement {
  const [puzzles, setPuzzles] = useState<TrainingItemRow[]>([])
  const [total, setTotal] = useState(0)
  const [totalPages, setTotalPages] = useState(1)
  const [pageIndex, setPageIndex] = useState(0)
  const [sorting, setSorting] = useState<SortingState>([])
  const [reloadKey, setReloadKey] = useState(0)
  const [loadedKey, setLoadedKey] = useState<string | null>(null)
  const [discarding, setDiscarding] = useState<number | null>(null)
  const [rowSelection, setRowSelection] = useState<RowSelectionState>({})
  const [discardingSelected, setDiscardingSelected] = useState(false)

  const requestKey = `${subsetId}|${pageIndex}|${reloadKey}|${JSON.stringify(sorting)}`
  const pending = loadedKey !== requestKey
  const initialLoading = pending && puzzles.length === 0
  const fetching = pending && puzzles.length > 0

  useEffect(() => {
    let cancelled = false
    const { sort, order } = toSortParams(sorting)
    api.subsets
      .getTrainingItems(subsetId, pageIndex + 1, sort, order)
      .then((result) => {
        if (cancelled) return
        setPuzzles(result.puzzles)
        setTotalPages(result.totalPages)
        setTotal(result.total)
        onTotalChange(result.total)
      })
      .catch(ignoreHandledError)
      .finally(() => { if (!cancelled) setLoadedKey(requestKey) })
    return () => { cancelled = true }
  }, [subsetId, pageIndex, sorting, onTotalChange, requestKey])

  const reload = (): void => { setReloadKey((k) => k + 1) }

  const refreshAfterRemoval = (removedCount: number): void => {
    setRowSelection({})
    const remaining = puzzles.length - removedCount
    const newPageIndex = remaining <= 0 && pageIndex > 0 ? pageIndex - 1 : pageIndex
    if (newPageIndex !== pageIndex) {
      setPageIndex(newPageIndex)
    } else {
      reload()
    }
  }

  const undoRemoval = async (trainingItemIds: number[]): Promise<void> => {
    try {
      await Promise.all(trainingItemIds.map((id) => api.subsets.restoreTrainingItem(subsetId, id)))
      reload()
      toast.success('Puzzles restored', {
        description: `${trainingItemIds.length} puzzle${trainingItemIds.length === 1 ? '' : 's'} put back.`,
      })
    } catch {
    }
  }

  const announceRemoval = (trainingItemIds: number[]): void => {
    toast.success(trainingItemIds.length === 1 ? 'Puzzle removed' : `${trainingItemIds.length} puzzles removed`, {
      duration: UNDO_TOAST_DURATION_MS,
      action: { label: 'Undo', onClick: () => void undoRemoval(trainingItemIds) },
    })
  }

  const handleDiscard = async (trainingItemId: number): Promise<void> => {
    setDiscarding(trainingItemId)
    try {
      await api.subsets.discardTrainingItem(subsetId, trainingItemId)
      refreshAfterRemoval(1)
      announceRemoval([trainingItemId])
    } catch {
    } finally {
      setDiscarding(null)
    }
  }

  const handleDiscardSelected = async (): Promise<void> => {
    const ids = Object.keys(rowSelection).map(Number)
    if (ids.length === 0) return
    setDiscardingSelected(true)
    try {
      await Promise.all(ids.map((id) => api.subsets.discardTrainingItem(subsetId, id)))
      refreshAfterRemoval(ids.length)
      announceRemoval(ids)
    } catch {
    } finally {
      setDiscardingSelected(false)
    }
  }

  const selectColumn: ColumnDef<StockFeatures, TrainingItemRow> = {
    id: 'select',
    header: ({ table }) => (
      <Checkbox
        checked={table.getIsAllPageRowsSelected() || (table.getIsSomePageRowsSelected() && 'indeterminate')}
        onCheckedChange={(value) => { table.toggleAllPageRowsSelected(value === true); }}
        aria-label="Select all"
      />
    ),
    cell: ({ row }) => (
      <Checkbox
        checked={row.getIsSelected()}
        onCheckedChange={(value) => { row.toggleSelected(value === true); }}
        aria-label="Select row"
      />
    ),
    enableSorting: false,
  }

  const actionColumn: ColumnDef<StockFeatures, TrainingItemRow> = {
    id: 'action',
    header: '',
    enableSorting: false,
    meta: { pinEnd: true } satisfies ColMeta,
    cell: ({ row }) => (
      <button
        type="button"
        onClick={() => void handleDiscard(row.original.trainingItemId)}
        disabled={discarding !== null || discardingSelected}
        className="flex h-8 w-8 items-center justify-center rounded text-muted-foreground hover:bg-accent hover:text-foreground disabled:opacity-40"
        aria-label="Remove puzzle"
      >
        {discarding === row.original.trainingItemId ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <Trash2 className="h-4 w-4" />
        )}
      </button>
    ),
  }

  const columns: ColumnDef<StockFeatures, TrainingItemRow>[] = [
    ...(!locked ? [selectColumn] : []),
    {
      id: 'sourceType',
      header: 'Type',
      enableSorting: false,
      cell: ({ row }) => <TrainingItemTypeBadge source={row.original.sourceType} />,
    },
    {
      id: 'ratingOrDifficulty',
      header: ({ column }) => <SortHeader column={column} label="Rating / Level" />,
      meta: { className: 'min-w-32' } satisfies ColMeta,
      cell: ({ row }) => <RatingOrDifficultyCell row={row.original} />,
    },
    {
      id: 'themes',
      header: 'Themes',
      enableSorting: false,
      meta: { className: 'min-w-52' } satisfies ColMeta,
      cell: ({ row }) => row.original.sourceType !== 'DECOY'
        ? <LabelBadges items={row.original.themes} />
        : null,
    },
    {
      id: 'opening',
      header: 'Opening',
      enableSorting: false,
      meta: { className: 'min-w-44' } satisfies ColMeta,
      cell: ({ row }) => <OpeningCell row={row.original} />,
    },
    {
      id: 'link',
      header: '',
      enableSorting: false,
      meta: { pinEnd: true, className: locked ? undefined : 'right-14' } satisfies ColMeta,
      cell: ({ row }) => {
        const url = row.original.analysisUrl
        if (!url) return null
        return (
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className="flex h-8 w-8 items-center justify-center rounded text-muted-foreground hover:bg-accent hover:text-foreground"
            aria-label="Open on Lichess"
          >
            <ExternalLink className="h-4 w-4" />
          </a>
        )
      },
    },
    ...(!locked ? [actionColumn] : []),
  ]

  const table = useTable({
    features: _features,
    data: puzzles,
    columns,
    manualSorting: true,
    manualPagination: true,
    pageCount: totalPages,
    enableRowSelection: !locked,
    getRowId: (row) => String(row.trainingItemId),
    state: {
      sorting,
      pagination: { pageIndex, pageSize: 25 },
      rowSelection,
    },
    onRowSelectionChange: setRowSelection,
    onSortingChange: (updater) => {
      const next = typeof updater === 'function' ? updater(sorting) : updater
      setSorting(next)
      setPageIndex(0)
    },
    onPaginationChange: (updater) => {
      const next =
        typeof updater === 'function' ? updater({ pageIndex, pageSize: 25 }) : updater
      setPageIndex(next.pageIndex)
    },
  })

  const selectedCount = table.getFilteredSelectedRowModel().rows.length
  const start = pageIndex * 25 + 1
  const end = Math.min(pageIndex * 25 + puzzles.length, total)

  return (
    <TooltipProvider delayDuration={200}>
    <div className="flex flex-col gap-4">
      {!locked && selectedCount > 0 && (
        <div className="flex items-center gap-3">
          <span className="text-xs text-muted-foreground">{selectedCount} selected</span>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void handleDiscardSelected()}
            disabled={discardingSelected || discarding !== null}
          >
            {discardingSelected ? (
              <><Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />Removing…</>
            ) : (
              <><Trash2 className="mr-1.5 h-3.5 w-3.5" />Remove selected</>
            )}
          </Button>
        </div>
      )}

      <div className={`overflow-hidden rounded-md border transition-opacity duration-150 ${fetching ? 'opacity-50' : ''}`}>
        <Table className="min-w-max">
          <TableHeader>
            {table.getHeaderGroups().map((hg) => (
              <TableRow key={hg.id}>
                {hg.headers.map((h, headerIndex) => {
                  const pin = pinnedCell(headerIndex, PINNED_COLUMNS, pinEndAt(hg.headers.map((header) => header.column), headerIndex))
                  return (
                    <TableHead key={h.id} {...pin} className={cn('whitespace-nowrap', pin.className, (h.column.columnDef.meta)?.className)}>
                      {h.isPlaceholder ? null : flexRender(h.column.columnDef.header, h.getContext())}
                    </TableHead>
                  )
                })}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {initialLoading && (
              <TableRow>
                <TableCell colSpan={columns.length} className="py-8 text-center text-sm text-muted-foreground">
                  Loading…
                </TableCell>
              </TableRow>
            )}
            {!initialLoading && table.getRowModel().rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={columns.length} className="py-8 text-center text-sm text-muted-foreground">
                  No puzzles yet.
                </TableCell>
              </TableRow>
            )}
            {!initialLoading &&
              table.getRowModel().rows.map((row) => (
                <TableRow key={row.id} data-state={row.getIsSelected() ? 'selected' : undefined}>
                  {row.getVisibleCells().map((cell, cellIndex, cells) => {
                    const pin = pinnedCell(cellIndex, PINNED_COLUMNS, pinEndAt(cells.map((c) => c.column), cellIndex))
                    return (
                      <TableCell key={cell.id} {...pin} className={cn('whitespace-nowrap', pin.className, (cell.column.columnDef.meta)?.className)}>
                        {flexRender(cell.column.columnDef.cell, cell.getContext())}
                      </TableCell>
                    )
                  })}
                </TableRow>
              ))}
          </TableBody>
        </Table>
      </div>

      <div className="flex flex-col items-start gap-3 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
        <span>
          {total === 0 ? 'No puzzles' : `Showing ${start}–${end} of ${total}`}
        </span>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => { table.previousPage(); }}
            disabled={!table.getCanPreviousPage() || initialLoading || fetching}
          >
            ← Prev
          </Button>
          <span className="tabular-nums">
            Page {pageIndex + 1} of {totalPages}
          </span>
          <Button
            variant="outline"
            size="sm"
            onClick={() => { table.nextPage(); }}
            disabled={!table.getCanNextPage() || initialLoading || fetching}
          >
            Next →
          </Button>
        </div>
      </div>
    </div>
    </TooltipProvider>
  )
}
