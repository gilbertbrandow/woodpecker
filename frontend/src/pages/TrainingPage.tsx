import { PageWrapper } from '../components/PageWrapper'
import type * as React from 'react'
import { useState, useEffect, useMemo, useCallback } from 'react'
import { useNavigate, useParams } from '@tanstack/react-router'
import { toast } from '../lib/toast'
import { Loader2, Target, Timer } from 'lucide-react'
import type { ColumnDef, StockFeatures } from '@tanstack/react-table'
import {
  ComposedChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
} from 'recharts'
import { useAuth } from '../context/auth'
import {
  api,
  type RunSlot,
  type Training,
  type TrainingInsights,
  type TrainingProgressData,
} from '../lib/api'
import {
  ChartContainer,
  ChartTooltip,
  type ChartConfig,
} from '../components/ui/chart'
import { useTrainingDetailStatus } from '../hooks/useTrainingDetailStatus'
import { useSetBreadcrumbTitle } from '../hooks/useSetBreadcrumbTitle'
import { StatusBadge, runStatusToStatusValue, trainingStateToStatusValue } from '../components/StatusBadge'
import { ProgressBar } from '../components/ProgressBar'
import { col, DataTable } from '../components/DataTable'
import { formatDate } from '../lib/utils'
import { TrainingProgressCard } from '../components/TrainingProgressCard'
import { CurrentTrainingStatus } from '../components/CurrentTrainingStatus'
import { CONCEPT_ICONS, DATA_ICONS } from '../lib/icons'
import { ignoreHandledError } from '../lib/noop'
import { useChartsReady } from '../hooks/useChartsReady'
import { TrainingTabs, type TrainingNextStep } from './TrainingTabs'
import { GoalPlan, formatAccuracy, formatSolveWindow, goalFromTarget, type Goal } from '../components/training/GoalPlan'
import { resolvedOf, runName, trainingName } from '../lib/progressCopy'
import { formatPercent, formatClock } from '../lib/format'

const ACCURACY_CONFIG: ChartConfig = {
  bar: { label: 'Accuracy %', color: 'hsl(var(--chart-1))' },
  trend: { label: 'Trend', color: 'hsl(var(--chart-2))' },
}

const SOLVE_TIME_CONFIG: ChartConfig = {
  bar: { label: 'Avg solve time', color: 'hsl(var(--chart-1))' },
  trend: { label: 'Trend', color: 'hsl(var(--chart-2))' },
}

interface RunStatPoint { label: string; value: number; trend: number | null; completed: boolean; inProgress: boolean }

function buildAccuracyData(runs: RunSlot[], runCount: number): RunStatPoint[] {
  return Array.from({ length: runCount }, (_, i) => {
    const run = runs.find((r) => r.runIndex === i && r.status !== 'aborted' && r.status !== 'not_started') ?? null
    if (run === null) return { label: runName(i), value: 0, trend: null, completed: false, inProgress: false }
    const solved = run.solvedCount ?? 0
    const solvedWithRetries = run.solvedWithRetriesCount ?? 0
    const failed = run.failedCount ?? 0
    const resolved = solved + solvedWithRetries + failed
    const acc = resolved > 0 ? Math.round((solved / resolved) * 1000) / 10 : 0
    if (run.status === 'active') {
      return { label: runName(i), value: acc, trend: null, completed: false, inProgress: true }
    }
    return { label: runName(i), value: acc, trend: acc, completed: true, inProgress: false }
  })
}

function buildSolveTimeData(insights: TrainingInsights | null, runs: RunSlot[], runCount: number): RunStatPoint[] {
  return Array.from({ length: runCount }, (_, i) => {
    const entry = insights?.runs.find((r) => r.runIndex === i)
    const isActive = runs.some((r) => r.runIndex === i && r.status === 'active')
    if (entry === undefined || entry.avgSolveTimeMs === null) {
      return { label: runName(i), value: 0, trend: null, completed: false, inProgress: isActive }
    }
    const secs = Math.round(entry.avgSolveTimeMs / 1000)
    if (isActive) {
      return { label: runName(i), value: secs, trend: null, completed: false, inProgress: true }
    }
    return { label: runName(i), value: secs, trend: secs, completed: true, inProgress: false }
  })
}

function isEarly(scheduledStartAt: string | null): boolean {
  return scheduledStartAt !== null && new Date(scheduledStartAt) > new Date()
}


export function TrainingPage(): React.ReactElement | null {
  const { user, loading: authLoading } = useAuth()
  const navigate = useNavigate()
  const { trainingId } = useParams({ from: '/app/app-shell/training/$trainingId' })
  const id = parseInt(trainingId, 10)

  const [training, setTraining] = useState<Training | null>(null)
  const [runs, setRuns] = useState<RunSlot[]>([])
  const [pageLoading, setPageLoading] = useState(true)
  const [startingIndex, setStartingIndex] = useState<number | null>(null)
  const [insights, setInsights] = useState<TrainingInsights | null>(null)
  const [progress, setProgress] = useState<TrainingProgressData | null>(null)
  const chartsReady = useChartsReady()
  const [editedGoals, setEditedGoals] = useState<Partial<Record<number, Goal>>>({})

  useSetBreadcrumbTitle(training ? trainingName(training) : undefined, undefined, 'Training')

  useEffect(() => {
    if (!authLoading && !user) {
      void navigate({ to: '/' })
    }
  }, [user, authLoading, navigate])

  const detailStatus = useTrainingDetailStatus(training === null ? null : training.id)

  useEffect(() => {
    if (!training) return
    api.training.getInsights(training.id).then(setInsights).catch(ignoreHandledError)
    api.training.getProgress(training.id).then(setProgress).catch(ignoreHandledError)
  }, [training])

  useEffect(() => {
    if (!user) return
    Promise.all([api.training.get(id), api.runs.list(id)])
      .then(([t, fetchedRuns]) => {
        setTraining(t)
        setRuns(fetchedRuns)
      })
      .catch(ignoreHandledError)
      .finally(() => { setPageLoading(false); })
  }, [id, user])


  const handleStartRun = useCallback(async (runIndex: number): Promise<void> => {
    if (startingIndex !== null || !training) return
    setStartingIndex(runIndex)
    try {
      const newRun = await api.runs.start(training.id, runIndex)
      api.runs.list(id).then(setRuns).catch(ignoreHandledError)
      void navigate({
        to: '/app/runs/$runId/solve',
        params: { runId: String(newRun.id) },
      })
    } catch {
      setStartingIndex(null)
    }
  }, [startingIndex, training, id, navigate])

  const handleAbortTraining = async (): Promise<boolean> => {
    if (!training) return false
    try {
      const updated = await api.training.abort(training.id)
      setTraining(updated)
      return true
    } catch {
      return false
    }
  }

  const saveGoal = async (runIndex: number, goal: Goal): Promise<void> => {
    if (!training) return
    try {
      await api.training.setRunTarget(training.id, runIndex, {
        targetAccuracy: goal.accuracy,
        targetMinSolveSeconds: goal.minSeconds,
        targetMaxSolveSeconds: goal.maxSeconds,
      })
      toast.success('Goals saved', { description: `Your goals for ${runName(runIndex)} have been updated.` })
    } catch {
    }
  }

  const runCount = training?.schedule.runCount ?? 0

  const accuracyData = useMemo(
    () => buildAccuracyData(runs, runCount),
    [runs, runCount],
  )
  const solveTimeData = useMemo(
    () => buildSolveTimeData(insights, runs, runCount),
    [insights, runs, runCount],
  )
  const solveTimeCompletedCount = solveTimeData.filter((d) => d.completed).length

  const goalPlan = useMemo<Goal[]>(
    () => Array.from({ length: training?.schedule.runCount ?? 0 }, (_, i) =>
      editedGoals[i] ?? goalFromTarget(training?.runTargets.find((rt) => rt.runIndex === i))),
    [training, editedGoals],
  )

  const runColumns = useMemo<ColumnDef<StockFeatures, RunSlot>[]>(() => {
    return [
      col({
        id: 'runIndex',
        accessorKey: 'runIndex',
        header: 'Run',
        meta: { icon: CONCEPT_ICONS.Run },
        enableSorting: false,
        cell: ({ row }) => (
          <span className="tabular-nums text-sm text-muted-foreground">{runName(row.original.runIndex)}</span>
        ),
      }),
      col({
        id: 'status',
        accessorKey: 'status',
        header: 'Status',
        meta: { icon: DATA_ICONS.status },
        enableSorting: false,
        cell: ({ row }) => (
          <StatusBadge status={runStatusToStatusValue(row.original.status)} />
        ),
      }),
      col({
        id: 'progress',
        header: 'Progress',
        meta: { icon: DATA_ICONS.progress },
        enableSorting: false,
        cell: ({ row }) => {
          const { totalItems, solvedCount, solvedWithRetriesCount, failedCount } = row.original
          if (totalItems === null) return <span className="text-sm text-muted-foreground/40">—</span>
          const resolved = (solvedCount ?? 0) + (solvedWithRetriesCount ?? 0) + (failedCount ?? 0)
          const progressValue = totalItems > 0 ? (resolved / totalItems) * 100 : 0
          const tooltipLabel = resolvedOf(resolved, totalItems)
          return <ProgressBar value={progressValue} tooltipLabel={tooltipLabel} className="w-28" />
        },
      }),
      col({
        id: 'goalAccuracy',
        header: 'Accuracy goal',
        meta: { icon: Target },
        enableSorting: false,
        cell: ({ row }) => {
          const g = goalPlan.at(row.original.runIndex)
          return <span className="text-sm tabular-nums text-muted-foreground">{g === undefined ? '—' : formatAccuracy(g)}</span>
        },
      }),
      col({
        id: 'goalSolveTime',
        header: 'Solve time goal',
        meta: { icon: Timer },
        enableSorting: false,
        cell: ({ row }) => {
          const g = goalPlan.at(row.original.runIndex)
          return <span className="text-sm tabular-nums text-muted-foreground">{g === undefined ? '—' : formatSolveWindow(g)}</span>
        },
      }),
      col({
        id: 'startedAt',
        accessorKey: 'startedAt',
        header: 'Started',
        meta: { icon: DATA_ICONS.started },
        enableSorting: false,
        cell: ({ row }) => {
          const slot = row.original
          if (slot.startedAt) return <span className="text-sm text-muted-foreground">{formatDate(slot.startedAt)}</span>
          if (slot.scheduledStartAt) return <span className="text-sm text-muted-foreground">{formatDate(slot.scheduledStartAt)}</span>
          return <span className="text-sm text-muted-foreground/40">—</span>
        },
      }),
      col({
        id: 'completedAt',
        accessorKey: 'completedAt',
        header: 'Completed',
        meta: { icon: DATA_ICONS.finished, defaultHidden: true },
        enableSorting: false,
        cell: ({ row }) => (
          <span className="text-sm text-muted-foreground">
            {row.original.completedAt
              ? formatDate(row.original.completedAt)
              : <span className="text-muted-foreground/40">—</span>}
          </span>
        ),
      }),
    ]
  }, [goalPlan])

  if (authLoading || !user) return null

  if (pageLoading) {
    return (
      <PageWrapper>
        <div className="flex justify-center py-12">
          <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
        </div>
      </PageWrapper>
    )
  }

  if (!training) {
    return (
      <PageWrapper>
        <p className="text-sm text-muted-foreground">Training not found.</p>
      </PageWrapper>
    )
  }

  const { schedule } = training
  const isOwner = training.owner.id === user.id
  const completedRunCount = runs.filter((r) => r.status === 'completed').length

  const perRunCharts = (
                <div className="flex flex-col gap-4">
                  {chartsReady && (
                    <>
                      <div className="rounded-md border p-4">
                        <div className="mb-4">
                          <p className="text-sm font-semibold">Accuracy per run</p>
                          <p className="mt-1 text-xs text-muted-foreground">
                            % of puzzles solved on first attempt
                          </p>
                        </div>
                        <ChartContainer config={ACCURACY_CONFIG} className="h-56 min-w-0 w-full">
                          <ComposedChart
                            data={accuracyData}
                            margin={{ top: 4, right: 4, left: 0, bottom: 0 }}
                            barCategoryGap="30%"
                          >
                            <CartesianGrid
                              vertical={false}
                              stroke="hsl(var(--border))"
                              strokeOpacity={1}
                            />
                            <XAxis
                              dataKey="label"
                              tickLine={false}
                              axisLine={false}
                              tick={{ fontSize: 10 }}
                            />
                            <YAxis hide domain={[0, 100]} />
                            <ChartTooltip
                              content={({ active, payload }) => {
                                const point = payload.at(0)?.payload as RunStatPoint | undefined
                                if (!active || point === undefined) return null
                                if (!point.completed && !point.inProgress) return null
                                return (
                                  <div className="rounded-md border bg-background px-3 py-2 text-xs shadow-md">
                                    <p className="font-medium">{point.label}{point.inProgress ? ' (in progress)' : ''}</p>
                                    <p className="text-muted-foreground">{formatPercent(point.value)}</p>
                                  </div>
                                )
                              }}
                            />
                            <Bar
                              dataKey="value"
                              isAnimationActive={false}
                              shape={(props: unknown) => {
                                const { x, y, width, height, inProgress } = props as { x: number; y: number; width: number; height: number; inProgress: boolean }
                                return <rect x={x} y={y} width={width} height={Math.max(0, height)} fill="var(--color-bar)" fillOpacity={inProgress ? 0.45 : 1} rx={2} ry={2} />
                              }}
                            />
                            {completedRunCount >= 2 && (
                              <Line
                                dataKey="trend"
                                stroke="var(--color-trend)"
                                strokeWidth={2}
                                dot={false}
                                connectNulls={false}
                                isAnimationActive={false}
                              />
                            )}
                          </ComposedChart>
                        </ChartContainer>
                      </div>

                      <div className="rounded-md border p-4">
                        <div className="mb-4">
                          <p className="text-sm font-semibold">Avg solve time per run</p>
                          <p className="mt-1 text-xs text-muted-foreground">
                            Average time to solve each puzzle (m:ss)
                          </p>
                        </div>
                        {insights === null ? (
                          <div className="flex justify-center py-6">
                            <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                          </div>
                        ) : (
                          <ChartContainer config={SOLVE_TIME_CONFIG} className="h-56 min-w-0 w-full">
                            <ComposedChart
                              data={solveTimeData}
                              margin={{ top: 4, right: 4, left: 0, bottom: 0 }}
                              barCategoryGap="30%"
                            >
                              <CartesianGrid
                                vertical={false}
                                stroke="hsl(var(--border))"
                                strokeOpacity={1}
                              />
                              <XAxis
                                dataKey="label"
                                tickLine={false}
                                axisLine={false}
                                tick={{ fontSize: 10 }}
                              />
                              <YAxis hide />
                              <ChartTooltip
                                content={({ active, payload }) => {
                                  const point = payload.at(0)?.payload as RunStatPoint | undefined
                                  if (!active || point === undefined) return null
                                  if (!point.completed && !point.inProgress) return null
                                  return (
                                    <div className="rounded-md border bg-background px-3 py-2 text-xs shadow-md">
                                      <p className="font-medium">{point.label}{point.inProgress ? ' (in progress)' : ''}</p>
                                      <p className="text-muted-foreground">
                                        {point.value > 0 ? formatClock(point.value) : '—'}
                                      </p>
                                    </div>
                                  )
                                }}
                              />
                              <Bar
                                dataKey="value"
                                isAnimationActive={false}
                                shape={(props: unknown) => {
                                  const { x, y, width, height, inProgress } = props as { x: number; y: number; width: number; height: number; inProgress: boolean }
                                  return <rect x={x} y={y} width={width} height={Math.max(0, height)} fill="var(--color-bar)" fillOpacity={inProgress ? 0.45 : 1} rx={2} ry={2} />
                                }}
                              />
                              {solveTimeCompletedCount >= 2 && (
                                <Line
                                  dataKey="trend"
                                  stroke="var(--color-trend)"
                                  strokeWidth={2}
                                  dot={false}
                                  connectNulls={false}
                                  isAnimationActive={false}
                                />
                              )}
                            </ComposedChart>
                          </ChartContainer>
                        )}
                      </div>
                    </>
                  )}
                </div>
  )

  const activeRun = runs.find((r) => r.status === 'active')
  const canManage = isOwner && (training.status === 'not_started' || training.status === 'in_progress')
  let next: TrainingNextStep = null
  if (canManage && activeRun !== undefined && activeRun.id !== null) {
    next = { kind: 'continue', runId: activeRun.id }
  } else if (canManage && completedRunCount < schedule.runCount) {
    const slot = runs.find((r) => r.runIndex === completedRunCount)
    next = {
      kind: 'start',
      runIndex: completedRunCount,
      early: isEarly(slot?.scheduledStartAt ?? null),
      starting: startingIndex !== null,
    }
  }

  return (
      <TrainingTabs
        p={{
          training,
          status: training.status === 'in_progress' ? trainingStateToStatusValue(detailStatus?.state ?? training.status) : training.status,
          isOwner,
          hasStartedRuns: runs.some((r) => r.status !== 'not_started'),
          next,
          onStartRun: (i) => void handleStartRun(i),
          abort: handleAbortTraining,
          goalPlan: (
            <GoalPlan
              statuses={Array.from({ length: schedule.runCount }, (_, i) =>
                runStatusToStatusValue(runs.find((r) => r.runIndex === i)?.status ?? 'not_started'),
              )}
              plan={goalPlan}
              onChange={(i, g) => { setEditedGoals((prev) => ({ ...prev, [i]: g })) }}
              onCommit={(i, g) => { void saveGoal(i, g) }}
              editable={canManage}
            />
          ),
          overview: (
            <div className="overflow-hidden rounded-md border">
              {detailStatus && <div className="border-b"><CurrentTrainingStatus status={detailStatus} /></div>}
              {progress ? (
                <TrainingProgressCard progress={progress} bordered={false} />
              ) : (
                <div className="flex justify-center py-6">
                  <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                </div>
              )}
            </div>
          ),
          runs: (
            <DataTable
              pinnedColumns={1}
              tableId={false}
              columns={runColumns}
              data={runs}
              hideSearch
              pageSize={schedule.runCount}
              initialSorting={[]}
              onRowClick={(slot) => { if (slot.id !== null) void navigate({ to: '/app/runs/$runId', params: { runId: String(slot.id) } }) }}
              getRowClassName={(slot) => slot.id !== null ? 'cursor-pointer' : ''}
              emptyMessage="No runs yet."
            />
          ),
          performance: perRunCharts,
        }}
      />
  )
}
