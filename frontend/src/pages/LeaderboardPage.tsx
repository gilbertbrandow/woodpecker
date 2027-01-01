import type * as React from 'react'
import { useMemo } from 'react'
import { useNavigate, Link } from '@tanstack/react-router'
import { Activity, CheckCircle2, XCircle } from 'lucide-react'
import { PageWrapper } from '../components/PageWrapper'
import { useAuth } from '../context/auth'
import { ServerDataTable, serverCol, serverActionCol, type ServerColumn } from '../components/ServerDataTable'
import type { FiltersOf } from '../components/ServerDataTable'
import { useUserFilterSpec } from '../hooks/useUserFilterSpec'
import { useScheduleFilterSpec } from '../hooks/useScheduleFilterSpec'
import { useScheduleSetFilterSpec } from '../hooks/useScheduleSetFilterSpec'
import { DATA_ICONS, CONCEPT_ICONS } from '../lib/icons'
import { UserAvatar } from '../components/UserAvatar'
import { StatusBadge, runStatusToStatusValue } from '../components/StatusBadge'
import { formatDate, formatNumber } from '../lib/utils'
import { ScarecrowIcon } from '../components/TrainingItemTypeBadge'
import { PositionBadge, getGlobalPosition } from '../components/leaderboard/PositionBadge'
import { api } from '../lib/api'
import type { LeaderboardRun, WeeklyLeaderboardRow } from '../lib/api'
import { formatDelta } from '../components/leaderboard/formatDelta'
import { formatClockMs, formatPercent } from '../lib/format'
import { runName } from '../lib/progressCopy'

const PAGE_SIZE = 50
const WEEKLY_PAGE_SIZE = 10

const RUN_STARTED_FILTER = {
  type: 'date' as const,
  key: 'startedAt' as const,
  label: 'Started',
  icon: DATA_ICONS.started,
}

const RUN_AVG_RATING_FILTER = {
  type: 'range' as const,
  key: 'avgRating' as const,
  label: 'Avg rating',
  min: 1000,
  max: 3000,
  step: 50,
  icon: DATA_ICONS.rating,
}

const RUN_RESOLVED_FILTER = {
  type: 'range' as const,
  key: 'resolvedCount' as const,
  label: 'Attempts completed',
  min: 0,
  max: 1000,
  step: 10,
  icon: DATA_ICONS.attempts,
}

const WEEKLY_PUZZLES_FILTER = {
  type: 'range' as const,
  key: 'puzzles' as const,
  label: 'Puzzles',
  min: 0,
  max: 1000,
  step: 10,
  icon: DATA_ICONS.puzzles,
}

const WEEKLY_AVG_RATING_FILTER = {
  type: 'range' as const,
  key: 'avgRating' as const,
  label: 'Avg rating',
  min: 1000,
  max: 3000,
  step: 50,
  icon: DATA_ICONS.rating,
}

const RUN_STATUS_FILTER = {
  type: 'multi' as const,
  key: 'status' as const,
  label: 'Status',
  icon: Activity,
  options: {
    active: { label: 'Active', icon: <Activity className="h-3.5 w-3.5 text-blue-500" /> },
    completed: { label: 'Completed', icon: <CheckCircle2 className="h-3.5 w-3.5 text-green-600" /> },
    aborted: { label: 'Aborted', icon: <XCircle className="h-3.5 w-3.5 text-red-600" /> },
  },
}


export function LeaderboardPage(): React.ReactElement | null {
  const { user } = useAuth()
  const navigate = useNavigate()

  const userFilterSpec = useUserFilterSpec('userId')
  const scheduleFilterSpec = useScheduleFilterSpec('scheduleId')
  const scheduleSetFilterSpec = useScheduleSetFilterSpec('scheduleIds')

  const runSource = useMemo(() => api.leaderboard.listRuns(), [])
  const weeklySource = useMemo(() => api.leaderboard.listWeekly(), [])

  const runFilters = useMemo<FiltersOf<typeof runSource>>(
    () => [{ type: 'search', key: 'q' }, userFilterSpec, RUN_STATUS_FILTER, scheduleFilterSpec, RUN_STARTED_FILTER, RUN_AVG_RATING_FILTER, RUN_RESOLVED_FILTER],
    [userFilterSpec, scheduleFilterSpec],
  )

  const weeklyFilters = useMemo<FiltersOf<typeof weeklySource>>(
    () => [{ type: 'search', key: 'q' }, userFilterSpec, WEEKLY_PUZZLES_FILTER, WEEKLY_AVG_RATING_FILTER, scheduleSetFilterSpec],
    [userFilterSpec, scheduleSetFilterSpec],
  )


  const runColumns = useMemo<ServerColumn<LeaderboardRun>[]>(() => [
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
      id: 'schedule',
      accessorFn: (r) => String(r.scheduleId),
      header: 'Schedule',
      meta: { icon: CONCEPT_ICONS.Schedule },
      cell: ({ row }) => (
        <Link
          to="/app/schedules/$scheduleId"
          params={{ scheduleId: String(row.original.scheduleId) }}
          className="font-medium hover:underline"
          onClick={(e) => { e.stopPropagation(); }}
        >
          {row.original.scheduleName}
        </Link>
      ),
    }),
    serverCol({
      id: 'runNumber',
      accessorFn: (r) => String(r.runIndex + 1),
      header: 'Run',
      meta: { icon: CONCEPT_ICONS.Run },
      cell: ({ row }) => (
        <span className="tabular-nums">{runName(row.original.runIndex)}</span>
      ),
    }),
    serverCol({
      id: 'status',
      accessorKey: 'status',
      header: 'Status',
      meta: { icon: DATA_ICONS.status },
      cell: ({ row }) => (
        <StatusBadge status={runStatusToStatusValue(row.original.status)} />
      ),
    }),
    serverCol({
      id: 'startedAt',
      accessorFn: (r) => new Date(r.startedAt).getTime(),
      header: 'Started',
      meta: { icon: DATA_ICONS.started },
      cell: ({ row }) => (
        <span className="text-muted-foreground">{formatDate(row.original.startedAt)}</span>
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
    serverCol({
      id: 'avgTimeSolvedMs',
      accessorFn: (r) => r.avgTimeSolvedMs ?? Infinity,
      header: 'Avg time (solved)',
      meta: { rankDesc: false, icon: DATA_ICONS.time, defaultHidden: true },
      cell: ({ row }) =>
        row.original.avgTimeSolvedMs !== null ? (
          <span className="tabular-nums">{formatClockMs(row.original.avgTimeSolvedMs)}</span>
        ) : (
          <span className="text-muted-foreground">—</span>
        ),
    }),
    serverCol({
      id: 'avgTimeFailedMs',
      accessorFn: (r) => r.avgTimeFailedMs ?? Infinity,
      header: 'Avg time (failed)',
      meta: { rankDesc: false, icon: DATA_ICONS.time, defaultHidden: true },
      cell: ({ row }) =>
        row.original.avgTimeFailedMs !== null ? (
          <span className="tabular-nums">{formatClockMs(row.original.avgTimeFailedMs)}</span>
        ) : (
          <span className="text-muted-foreground">—</span>
        ),
    }),
    serverCol({
      id: 'resolvedCount',
      accessorFn: (r) => r.resolvedCount,
      header: 'Attempts completed',
      meta: { icon: DATA_ICONS.attempts },
      cell: ({ row }) => (
        <span className="tabular-nums">
          {formatNumber(row.original.resolvedCount)} / {formatNumber(row.original.totalPuzzles)}
        </span>
      ),
    }),
  ], [user?.id])  

  const weeklyColumns = useMemo<ServerColumn<WeeklyLeaderboardRow>[]>(() => [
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
      id: 'schedules',
      header: 'Schedules',
      meta: { icon: CONCEPT_ICONS.Schedule, defaultHidden: true },
      cell: ({ row }) => {
        const names = row.original.scheduleNames
        if (names.length === 0) return <span className="text-muted-foreground">—</span>
        return (
          <span className="flex items-center gap-1">
            <span className="truncate max-w-32">{names[0]}</span>
            {names.length > 1 && (
              <span className="text-xs text-muted-foreground shrink-0">+{names.length - 1}</span>
            )}
          </span>
        )
      },
    }),
    serverCol({
      id: 'puzzlesAttempted',
      accessorFn: (r) => r.puzzlesAttempted,
      header: 'Puzzles',
      meta: { icon: DATA_ICONS.puzzles },
      cell: ({ row }) => (
        <span className="tabular-nums font-medium">{row.original.puzzlesAttempted}</span>
      ),
    }),
    serverCol({
      id: 'lichessTacticPct',
      accessorFn: (r) => r.lichessTacticPct ?? -1,
      header: 'Tactical',
      meta: { icon: DATA_ICONS.tactical },
      cell: ({ row }) =>
        row.original.lichessTacticPct !== null ? (
          <span className="tabular-nums">{formatPercent(row.original.lichessTacticPct, 0)}</span>
        ) : (
          <span className="text-muted-foreground">—</span>
        ),
    }),
    serverCol({
      id: 'scrapedPositionalPct',
      accessorFn: (r) => r.scrapedPositionalPct ?? -1,
      header: 'Positional',
      meta: { icon: DATA_ICONS.positional },
      cell: ({ row }) =>
        row.original.scrapedPositionalPct !== null ? (
          <span className="tabular-nums">{formatPercent(row.original.scrapedPositionalPct, 0)}</span>
        ) : (
          <span className="text-muted-foreground">—</span>
        ),
    }),
    serverCol({
      id: 'decoyPct',
      accessorFn: (r) => r.decoyPct ?? -1,
      header: 'Decoy',
      meta: { icon: ScarecrowIcon },
      cell: ({ row }) =>
        row.original.decoyPct !== null ? (
          <span className="tabular-nums">{formatPercent(row.original.decoyPct, 0)}</span>
        ) : (
          <span className="text-muted-foreground">—</span>
        ),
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
      id: 'avgAccuracyPct',
      accessorFn: (r) => r.avgAccuracyPct ?? -1,
      header: 'Accuracy',
      meta: { icon: DATA_ICONS.accuracy },
      cell: ({ row }) =>
        row.original.avgAccuracyPct !== null ? (
          <span className="tabular-nums">{formatPercent(row.original.avgAccuracyPct)}</span>
        ) : (
          <span className="text-muted-foreground">—</span>
        ),
    }),
    serverCol({
      id: 'avgSolveTimeMs',
      accessorFn: (r) => r.avgSolveTimeMs ?? Infinity,
      header: 'Avg solve time',
      meta: { rankDesc: false, icon: DATA_ICONS.time },
      cell: ({ row }) =>
        row.original.avgSolveTimeMs !== null ? (
          <span className="tabular-nums">{formatClockMs(row.original.avgSolveTimeMs)}</span>
        ) : (
          <span className="text-muted-foreground">—</span>
        ),
    }),
  ], [user?.id])  

  if (!user) return null

  return (
    <PageWrapper className="flex flex-col gap-8">
      <h1 className="text-base font-semibold">Leaderboards</h1>

      <section className="flex flex-col gap-3">
        <div className="flex items-center justify-between border-b pb-2.5">
          <span className="text-sm font-medium">Weekly board</span>
          <span className="hidden text-xs text-muted-foreground sm:block">
            One row per user, rolling 7 days
          </span>
        </div>
        <ServerDataTable
          pinnedColumns={2}
          tableId="weekly"
          columns={weeklyColumns}
          filters={weeklyFilters}
          pageSize={WEEKLY_PAGE_SIZE}
          source={weeklySource}
          getRowClassName={(r) => user.id === r.user.id ? 'bg-muted/50' : ''}
          emptyMessage="No activity in the last 7 days."
        />
      </section>

      <section className="flex flex-col gap-3">
        <div className="flex items-center justify-between border-b pb-2.5">
          <span className="flex items-center gap-1.5 text-sm font-medium">Run board</span>
          <span className="hidden text-xs text-muted-foreground sm:block">
            One row per run
          </span>
        </div>
        <ServerDataTable
          pinnedColumns={2}
          tableId="run"
          columns={runColumns}
          filters={runFilters}
          pageSize={PAGE_SIZE}
          source={runSource}
          onRowClick={(r) =>
            void navigate({
              to: '/app/training/$trainingId',
              params: { trainingId: String(r.trainingId) },
            })
          }
          getRowClassName={(r) => user.id === r.user.id ? 'bg-muted/50' : ''}
          emptyMessage="No runs match your filters."
        />
      </section>
    </PageWrapper>
  )
}
