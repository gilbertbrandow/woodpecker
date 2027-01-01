import type * as React from 'react'
import { useMemo, useState } from 'react'
import { useAuth } from '../../context/auth'
import { ServerDataTable, serverCol, serverActionCol, type ServerColumn } from '../ServerDataTable'
import { api, type LeaderboardRun } from '../../lib/api'
import { DATA_ICONS } from '../../lib/icons'
import { UserAvatar } from '../UserAvatar'
import { formatNumber } from '../../lib/utils'
import { PositionBadge, getGlobalPosition } from '../leaderboard/PositionBadge'
import { formatDelta } from '../leaderboard/formatDelta'
import { formatClockMs, formatPercent } from '../../lib/format'

const PAGE_SIZE = 10


interface Props {
  trainingId: number
  runIndex: number
  initialRows?: LeaderboardRun[]
}

export function DashboardLeaderboard({ trainingId, runIndex, initialRows }: Props): React.ReactElement {
  const { user } = useAuth()

  const columns = useMemo<ServerColumn<LeaderboardRun>[]>(
    () => [
      serverActionCol({
        id: 'position',
        header: '',
        meta: { className: 'w-12' },
        cell: ({ row, table }) => {
          return <PositionBadge position={getGlobalPosition(row, table)} />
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
            <span className="tabular-nums">{formatPercent(row.original.accuracyPct)}</span>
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
            <span className="tabular-nums">{formatClockMs(row.original.avgSolveTimeMs)}</span>
          ) : (
            <span className="text-muted-foreground">—</span>
          ),
      }),
    ],
    [user?.id],
  )

  const [initialData] = useState(
    () => (initialRows ? { items: initialRows, total: initialRows.length } : undefined),
  )

  const source = useMemo(
    () =>
      api.leaderboard.listRunsByTraining(trainingId, runIndex),
    [trainingId, runIndex],
  )

  return (
    <ServerDataTable
      pinnedColumns={2}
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
