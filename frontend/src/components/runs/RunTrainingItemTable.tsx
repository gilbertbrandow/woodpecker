import type * as React from 'react'
import { useCallback, useMemo } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { ExternalLink, Play, Eye, Zap, Compass, Check, CheckCheck, Timer, Clock, XCircle } from 'lucide-react'
import { DATA_ICONS } from '../../lib/icons'
import { StatusBadge } from '../StatusBadge'
import { TrainingItemTypeBadge, ScarecrowIcon } from '../TrainingItemTypeBadge'
import { Tooltip, TooltipContent, TooltipTrigger } from '../ui/tooltip'
import { ServerDataTable, serverCol, serverActionCol, type ServerColumn, type FiltersOf } from '../ServerDataTable'
import { api, type RunTrainingItemListItem } from '../../lib/api'
import { formatSolveTimeMs } from '../../lib/utils'

const PAGE_SIZE = 25

const FILTERS: FiltersOf<ReturnType<typeof api.runs.listTrainingItems>> = [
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
    type: 'multi',
    key: 'positionStatus',
    label: 'Status',
    icon: DATA_ICONS.status,
    options: {
      not_started: { label: 'Not started', icon: <Timer className="h-3.5 w-3.5" /> },
      in_progress: { label: 'In progress', icon: <Clock className="h-3.5 w-3.5" /> },
      solved: { label: 'Solved', icon: <Check className="h-3.5 w-3.5" /> },
      solved_with_retries: { label: 'Solved (retries)', icon: <CheckCheck className="h-3.5 w-3.5" /> },
      failed: { label: 'Failed', icon: <XCircle className="h-3.5 w-3.5" /> },
    },
  },
  {
    type: 'duration',
    key: 'timeMs',
    label: 'Time',
    icon: DATA_ICONS.time,
    min: 0,
    max: 600000,
    step: 5000,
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

interface Props {
  runId: number
  runIdStr: string
  isActive: boolean
}

interface ActionButtonProps {
  tooltip: string
  onClick?: (e: React.MouseEvent) => void
  disabled?: boolean
  children: React.ReactNode
}

function ActionButton({ tooltip, onClick, disabled = false, children }: ActionButtonProps): React.ReactElement {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span className="inline-flex">
          <button
            type="button"
            disabled={disabled}
            onClick={onClick}
            className={`flex h-8 w-8 items-center justify-center rounded text-muted-foreground transition-colors ${
              disabled
                ? 'cursor-not-allowed opacity-35'
                : 'hover:bg-accent hover:text-foreground'
            }`}
          >
            {children}
          </button>
        </span>
      </TooltipTrigger>
      <TooltipContent>{tooltip}</TooltipContent>
    </Tooltip>
  )
}

const columns: ServerColumn<RunTrainingItemListItem>[] = [
  serverActionCol({
    accessorKey: 'position',
    header: '#',
    meta: { className: 'w-0' },
    cell: ({ row }) => (
      <span className="font-mono text-sm text-muted-foreground">{row.original.position + 1}</span>
    ),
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
    cell: ({ row }) => (
      <span className="tabular-nums">{row.original.ratingDisplay ?? '—'}</span>
    ),
  }),
  serverCol({
    accessorKey: 'positionStatus',
    header: 'Status',
    meta: { className: 'min-w-32', icon: DATA_ICONS.status },
    cell: ({ row }) => <StatusBadge status={row.original.positionStatus} />,
  }),
  serverCol({
    accessorKey: 'timeMs',
    header: 'Time',
    meta: { className: 'min-w-28', icon: DATA_ICONS.time },
    cell: ({ row }) => (
      <span className="tabular-nums">
        {row.original.timeMs !== null ? formatSolveTimeMs(row.original.timeMs) : '—'}
      </span>
    ),
  }),
  serverCol({
    accessorKey: 'tryCount',
    header: 'Tries',
    meta: { className: 'min-w-20 text-right', icon: DATA_ICONS.tries },
    cell: ({ row }) => (
      <span className="tabular-nums">{row.original.tryCount > 0 ? row.original.tryCount : '—'}</span>
    ),
  }),
]

export function RunTrainingItemTable({ runId, runIdStr, isActive }: Props): React.ReactElement {
  const navigate = useNavigate()

  const openSolveItem = useCallback((runTrainingItemId: number): void => {
    if (!isActive) return
    void navigate({
      to: '/app/runs/$runId/training-items/$runTrainingItemId',
      params: { runId: runIdStr, runTrainingItemId: String(runTrainingItemId) },
    })
  }, [isActive, runIdStr, navigate])

  const actionColumns = useMemo<ServerColumn<RunTrainingItemListItem>[]>(
    () => [
    ...columns,
    serverActionCol({
      id: 'actions',
      header: '',
      meta: { className: 'w-0', pinEnd: true },
      cell: ({ row }) => {
        const item = row.original
        return (
          <div className="flex items-center gap-0.5">
            <ActionButton
              tooltip="Open on Lichess"
              onClick={(e) => {
                e.stopPropagation()
                window.open(item.analysisUrl, '_blank', 'noopener,noreferrer')
              }}
            >
              <ExternalLink className="h-4 w-4" />
            </ActionButton>
            <ActionButton
              tooltip={isActive ? 'Solve this puzzle' : 'Run is not active'}
              disabled={!isActive}
              onClick={(e) => {
                e.stopPropagation()
                openSolveItem(item.runTrainingItemId)
              }}
            >
              <Play className="h-4 w-4" />
            </ActionButton>
            <ActionButton
              tooltip="See overview"
              onClick={(e) => {
                e.stopPropagation()
                void navigate({
                  to: '/app/runs/$runId/training-items/$runTrainingItemId/overview',
                  params: {
                    runId: runIdStr,
                    runTrainingItemId: String(item.runTrainingItemId),
                  },
                })
              }}
            >
              <Eye className="h-4 w-4" />
            </ActionButton>
          </div>
        )
      },
    }),
  ],
    [isActive, runIdStr, navigate, openSolveItem],
  )

  const source = useMemo(() => api.runs.listTrainingItems(runId), [runId])

  return (
    <ServerDataTable
      pinnedColumns={1}
      columns={actionColumns}
      source={source}
      instanceKey={runId}
      pageSize={PAGE_SIZE}
      filters={FILTERS}
      emptyMessage="No puzzles yet."
      onRowClick={isActive ? (item) => { openSolveItem(item.runTrainingItemId); } : undefined}
    />
  )
}
