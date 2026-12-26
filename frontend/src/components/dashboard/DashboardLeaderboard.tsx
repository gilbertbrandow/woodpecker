import * as React from 'react'
import { useRef, useMemo } from 'react'
import { useAuth } from '../../context/auth'
import { ServerDataTable, serverCol, serverActionCol, type ServerColumn } from '../ServerDataTable'
import { api, type LeaderboardRun } from '../../lib/api'
import { observeFetch } from '../../lib/tableContract'
import { DATA_ICONS } from '../../lib/icons'
import { UserAvatar } from '../UserAvatar'
import { formatSolveTimeMs, formatNumber } from '../../lib/utils'
import { PositionBadge, getGlobalPosition } from '../leaderboard/PositionBadge'

const PAGE_SIZE = 10

function formatDelta(delta: number | null): React.ReactElement {
  if (delta === null) return <span className="text-muted-foreground">—</span>
  const sign = delta > 0 ? '+' : ''
  const color =
    delta > 0
      ? 'text-green-600 dark:text-green-400'
      : delta < 0
        ? 'text-red-600 dark:text-red-400'
        : 'text-muted-foreground'
  return (
    <span className={`tabular-nums text-xs ${color}`}>
      {sign}{delta.toFixed(1)}%
    </span>
  )
}

type Props = {
  trainingId: number
  runIndex: number
  initialRows?: LeaderboardRun[]
}

export function DashboardLeaderboard({ trainingId, runIndex, initialRows }: Props): React.ReactElement {
  const { user } = useAuth()
  const pageRef = useRef({ page: 1, pageSize: PAGE_SIZE })

  const columns = useMemo<ServerColumn<LeaderboardRun>[]>(
    () => [
      serverActionCol({
        id: 'position',
        header: '',
        meta: { className: 'w-12' },
        cell: ({ row, table }) => {
          const { page, pageSize } = pageRef.current
          return <PositionBadge position={(page - 1) * pageSize + getGlobalPosition(row, table)} />
        },
      }),
      serverCol({
        id: 'user',
        accessorFn: (r) => r.user.displayName,
        header: 'User',
        meta: { icon: DATA_ICONS.user },
        cell: ({ row }) => (
          <span className="flex items-center gap-2">
            <UserAvatar user={row.original.user} />
            <span className="font-medium">{row.original.user.displayName}</span>
            {user?.id === row.original.user.id && (
              <span className="text-xs text-muted-foreground font-normal">you</span>
            )}
          </span>
        ),
      }),
      serverCol({
        id: 'resolvedCount',
        accessorFn: (r) => r.resolvedCount,
        header: 'Solved',
        meta: { icon: DATA_ICONS.puzzles },
        cell: ({ row }) => (
          <span className="tabular-nums">
            {formatNumber(row.original.resolvedCount)} / {formatNumber(row.original.totalPuzzles)}
          </span>
        ),
      }),
      serverCol({
        id: 'accuracyPct',
        accessorFn: (r) => r.accuracyPct ?? -1,
        header: 'Accuracy',
        meta: { icon: DATA_ICONS.accuracy },
        cell: ({ row }) =>
          row.original.accuracyPct !== null ? (
            <span className="tabular-nums">{row.original.accuracyPct.toFixed(1)}%</span>
          ) : (
            <span className="text-muted-foreground">—</span>
          ),
      }),
      serverCol({
        id: 'deltaAccuracyPct',
        accessorFn: (r) => r.deltaAccuracyPct ?? -Infinity,
        header: 'Δ accuracy',
        meta: { icon: DATA_ICONS.delta },
        cell: ({ row }) => formatDelta(row.original.deltaAccuracyPct),
      }),
      serverCol({
        id: 'avgRating',
        accessorFn: (r) => r.avgRating ?? -1,
        header: 'Avg rating',
        meta: { icon: DATA_ICONS.rating },
        cell: ({ row }) =>
          row.original.avgRating !== null ? (
            <span className="tabular-nums">{Math.round(row.original.avgRating)}</span>
          ) : (
            <span className="text-muted-foreground">—</span>
          ),
      }),
      serverCol({
        id: 'avgSolveTimeMs',
        accessorFn: (r) => r.avgSolveTimeMs ?? Infinity,
        header: 'Avg time',
        meta: { rankDesc: false, icon: DATA_ICONS.time },
        cell: ({ row }) =>
          row.original.avgSolveTimeMs !== null ? (
            <span className="tabular-nums">{formatSolveTimeMs(row.original.avgSolveTimeMs)}</span>
          ) : (
            <span className="text-muted-foreground">—</span>
          ),
      }),
    ],
    [user?.id], // eslint-disable-line react-hooks/exhaustive-deps
  )

  const initialData = useMemo(
    () => (initialRows ? { items: initialRows, total: initialRows.length } : undefined),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )

  const source = useMemo(
    () =>
      observeFetch(api.leaderboard.listRunsByTraining(trainingId, runIndex), (params) => {
        pageRef.current = { page: params.page, pageSize: params.pageSize }
      }),
    [trainingId, runIndex],
  )

  return (
    <ServerDataTable
      columns={columns}
      source={source}
      initialData={initialData}
      instanceKey={`${trainingId}-${runIndex}`}
      pageSize={PAGE_SIZE}
      getRowClassName={(r) => (user?.id === r.user.id ? 'bg-muted/50' : '')}
      emptyMessage="No runs yet."
      compact
    />
  )
}
