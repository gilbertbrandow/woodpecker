import type * as React from 'react'
import { useMemo, useState } from 'react'
import { Compass, ExternalLink, Flame, Loader2, Trash2, Users, Zap } from 'lucide-react'
import { DATA_ICONS } from '../../lib/icons'
import { TrainingItemTypeBadge, ScarecrowIcon } from '../TrainingItemTypeBadge'
import { Badge } from '../ui/badge'
import { Button } from '../ui/button'
import { Checkbox } from '../ui/checkbox'
import { Tooltip, TooltipContent, TooltipTrigger } from '../ui/tooltip'
import { ServerDataTable, serverActionCol, serverCol, type FiltersOf, type ServerColumn } from '../ServerDataTable'
import { api, type SubsetTrainingItemListItem } from '../../lib/api'
import { toast } from '../../lib/toast'
import { formatNumber } from '../../lib/utils'

const PAGE_SIZE = 25
const SHOWN_THEMES = 3
const UNDO_TOAST_DURATION_MS = 8000

const FILTERS: FiltersOf<ReturnType<typeof api.subsets.listTrainingItems>> = [
  {
    type: 'multi',
    key: 'sourceType',
    label: 'Type',
    icon: DATA_ICONS.type,
    options: {
      LICHESS_TACTIC: { label: 'Tactical', icon: <Zap className="h-3.5 w-3.5" /> },
      SCRAPED_POSITIONAL: { label: 'Positional', icon: <Compass className="h-3.5 w-3.5" /> },
      DECOY: { label: 'Decoy', icon: <ScarecrowIcon className="h-3.5 w-3.5" /> },
    },
  },
  {
    type: 'range',
    key: 'rating',
    label: 'Rating',
    icon: DATA_ICONS.rating,
    min: 0,
    max: 3500,
    step: 50,
    formatValue: (v) => (v >= 3500 ? '3500+' : String(v)),
  },
]

const ROW_ACTION = 'flex h-8 w-8 items-center justify-center rounded text-muted-foreground hover:bg-accent hover:text-foreground disabled:opacity-40'

function Themes({ item }: { item: SubsetTrainingItemListItem }): React.ReactElement {
  const themes = item.source.themes
  if (themes.length === 0) return <span className="text-muted-foreground">—</span>
  const extra = themes.length - SHOWN_THEMES
  return (
    <div className="flex flex-wrap gap-1">
      {themes.slice(0, SHOWN_THEMES).map((t) => (
        <Badge key={t.name} variant="outline" className="text-xs font-normal">{t.displayName}</Badge>
      ))}
      {extra > 0 && <Badge variant="outline" className="text-xs font-normal">+{extra}</Badge>}
    </div>
  )
}

function numberOrDash(n: number | null): string {
  return n === null ? '—' : formatNumber(n)
}

function puzzleCount(n: number): string {
  return n === 1 ? '1 puzzle' : `${formatNumber(n)} puzzles`
}

function LichessLink({ url }: { url: string }): React.ReactElement {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => { e.stopPropagation() }}
          className={ROW_ACTION}
          aria-label="Open on Lichess"
        >
          <ExternalLink className="h-4 w-4" />
        </a>
      </TooltipTrigger>
      <TooltipContent>Open on Lichess</TooltipContent>
    </Tooltip>
  )
}

interface Removal {
  selected: ReadonlySet<number>
  pageIds: number[]
  busy: number | 'selected' | null
  toggle: (id: number, on: boolean) => void
  togglePage: (on: boolean) => void
  remove: (ids: number[]) => void
}

function selectColumn(r: Removal): ServerColumn<SubsetTrainingItemListItem> {
  const chosenOnPage = r.pageIds.filter((id) => r.selected.has(id)).length
  const allChosen = r.pageIds.length > 0 && chosenOnPage === r.pageIds.length
  return serverActionCol({
    id: 'select',
    header: () => (
      <Checkbox
        checked={allChosen || (chosenOnPage > 0 && 'indeterminate')}
        onCheckedChange={(value) => { r.togglePage(value === true) }}
        aria-label="Select all puzzles on this page"
      />
    ),
    meta: { className: 'w-0' },
    cell: ({ row }) => (
      <Checkbox
        checked={r.selected.has(row.original.trainingItemId)}
        onCheckedChange={(value) => { r.toggle(row.original.trainingItemId, value === true) }}
        aria-label="Select puzzle"
      />
    ),
  })
}

function columns(removal: Removal | null): ServerColumn<SubsetTrainingItemListItem>[] {
  return [
    ...(removal === null ? [] : [selectColumn(removal)]),
    serverActionCol({
      accessorKey: 'position',
      header: '#',
      meta: { className: 'w-0' },
      cell: ({ row }) => <span className="font-mono text-sm text-muted-foreground">{row.original.position + 1}</span>,
    }),
    serverCol({
      id: 'sourceType',
      header: 'Type',
      meta: { icon: DATA_ICONS.type },
      cell: ({ row }) => <TrainingItemTypeBadge source={row.original.source.sourceType} />,
    }),
    serverCol({
      id: 'rating',
      header: 'Rating',
      meta: { className: 'min-w-24', icon: DATA_ICONS.rating },
      cell: ({ row }) => <span className="tabular-nums">{row.original.ratingDisplay ?? '—'}</span>,
    }),
    serverCol({
      id: 'themes',
      header: 'Themes',
      meta: { className: 'min-w-56', icon: DATA_ICONS.type },
      cell: ({ row }) => <Themes item={row.original} />,
    }),
    serverCol({
      id: 'popularity',
      header: 'Popularity',
      meta: { className: 'min-w-24 text-right', icon: Flame },
      cell: ({ row }) => <span className="tabular-nums">{numberOrDash(row.original.popularity)}</span>,
    }),
    serverCol({
      id: 'nbPlays',
      header: 'Plays',
      meta: { className: 'min-w-24 text-right', icon: Users },
      cell: ({ row }) => <span className="tabular-nums">{numberOrDash(row.original.nbPlays)}</span>,
    }),
    serverActionCol({
      id: 'actions',
      header: '',
      meta: { className: 'w-0', pinEnd: true },
      cell: ({ row }) => {
        const id = row.original.trainingItemId
        return (
          <div className="flex items-center">
            <LichessLink url={row.original.analysisUrl} />
            {removal !== null && (
              <button
                type="button"
                onClick={() => { removal.remove([id]) }}
                disabled={removal.busy !== null}
                className={ROW_ACTION}
                aria-label="Remove puzzle"
              >
                {removal.busy === id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
              </button>
            )}
          </div>
        )
      },
    }),
  ]
}

export function SubsetTrainingItemTable({
  subsetId,
  editable,
  onPuzzlesChange,
}: {
  subsetId: number
  editable: boolean
  onPuzzlesChange?: () => void
}): React.ReactElement {
  const source = useMemo(() => api.subsets.listTrainingItems(subsetId), [subsetId])
  const [refreshKey, setRefreshKey] = useState(0)
  const [pageIds, setPageIds] = useState<number[]>([])
  const [selected, setSelected] = useState<ReadonlySet<number>>(() => new Set())
  const [busy, setBusy] = useState<Removal['busy']>(null)

  const changed = (): void => {
    setSelected(new Set())
    setRefreshKey((k) => k + 1)
    onPuzzlesChange?.()
  }

  const settle = async (ids: number[], call: (id: number) => Promise<void>): Promise<number[]> => {
    const results = await Promise.allSettled(ids.map(call))
    const done = ids.filter((_, i) => results[i]?.status === 'fulfilled')
    if (done.length > 0) changed()
    return done
  }

  const restore = async (ids: number[]): Promise<void> => {
    const done = await settle(ids, (id) => api.subsets.restoreTrainingItem(subsetId, id))
    if (done.length > 0) toast.success('Puzzles restored', { description: `${puzzleCount(done.length)} put back.` })
  }

  const remove = (ids: number[], marker: Removal['busy']): void => {
    setBusy(marker)
    void settle(ids, (id) => api.subsets.discardTrainingItem(subsetId, id))
      .then((done) => {
        if (done.length === 0) return
        toast.success(done.length === 1 ? 'Puzzle removed' : `${formatNumber(done.length)} puzzles removed`, {
          duration: UNDO_TOAST_DURATION_MS,
          action: { label: 'Undo', onClick: () => void restore(done) },
        })
      })
      .finally(() => { setBusy(null) })
  }

  const removal: Removal | null = editable
    ? {
        selected,
        pageIds,
        busy,
        toggle: (id, on) => {
          setSelected((prev) => {
            const next = new Set(prev)
            if (on) next.add(id)
            else next.delete(id)
            return next
          })
        },
        togglePage: (on) => { setSelected(on ? new Set(pageIds) : new Set()) },
        remove: (ids) => { remove(ids, ids.length === 1 ? (ids.at(0) ?? null) : 'selected') },
      }
    : null

  return (
    <div className="flex flex-col gap-4">
      {removal !== null && selected.size > 0 && (
        <div className="flex items-center gap-3">
          <span className="text-xs text-muted-foreground">{formatNumber(selected.size)} selected</span>
          <Button variant="outline" size="sm" onClick={() => { remove([...selected], 'selected') }} disabled={busy !== null}>
            {busy === 'selected'
              ? <><Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />Removing…</>
              : <><Trash2 className="mr-1.5 h-3.5 w-3.5" />Remove selected</>}
          </Button>
        </div>
      )}
      <ServerDataTable
        pinnedColumns={removal === null ? 1 : 2}
        columns={columns(removal)}
        source={source}
        instanceKey={subsetId}
        refreshKey={refreshKey}
        tableId="puzzles"
        pageSize={PAGE_SIZE}
        filters={FILTERS}
        onDataChange={(items) => {
          setPageIds(items.map((item) => item.trainingItemId))
          setSelected(new Set())
        }}
        emptyMessage="No puzzles."
      />
    </div>
  )
}
