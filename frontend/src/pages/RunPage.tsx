import { PageWrapper } from '../components/PageWrapper'
import type * as React from 'react'
import { useState, useEffect, useMemo } from 'react'
import { useNavigate, useParams } from '@tanstack/react-router'
import { toast } from '../lib/toast'
import { Play } from 'lucide-react'
import { useAuth } from '../context/auth'
import {
  api,
  type Run,
  type Training,
} from '../lib/api'
import { formatNumber } from '../lib/utils'
import { useSetBreadcrumbTitle } from '../hooks/useSetBreadcrumbTitle'
import { useTrainingDetailStatus } from '../hooks/useTrainingDetailStatus'
import { runHeaderStatus } from '../components/StatusBadge'
import {
  Table,
  TableBody,
  TableCell,
  TableRow,
} from '../components/ui/table'
import { RunTrainingItemTable } from '../components/runs/RunTrainingItemTable'
import { RunPaceCard } from '../features/board/RunPaceCard'
import { StatGroup } from '../components/StatGroup'
import { ignoreHandledError } from '../lib/noop'
import { ConfigSection, EmptyState } from '../components/entity/EntityPage'
import { RunTabs } from './RunTabs'
import { GoalFields, goalFromTarget, type Goal } from '../components/training/GoalPlan'
import { runName, trainingName } from '../lib/progressCopy'
import { formatClockMs, formatPercent } from '../lib/format'

function InsightsTab({ run }: { run: Run }): React.ReactElement {
  const resolvedCount = run.solvedCount + run.solvedWithRetriesCount + run.failedCount
  const accuracyPct =
    resolvedCount > 0 ? formatPercent((run.solvedCount / resolvedCount) * 100) : null
  const completionPct =
    run.totalItems > 0 ? formatPercent((resolvedCount / run.totalItems) * 100) : null

  const avgMs = run.avgSolveTimeMs
  const fastestMs = run.fastestSolveTimeMs

  if (resolvedCount === 0) {
    return (
      <EmptyState
        icon={<Play />}
        title="No results yet"
        description="Results show up here as you solve the puzzles in this run."
      />
    )
  }

  return (
    <div className="flex flex-col gap-8">
      <StatGroup
        stats={[
          { label: 'Accuracy', value: accuracyPct ?? '—' },
          { label: 'Completion', value: completionPct ?? '—' },
          { label: 'Avg solve time', value: avgMs !== null ? formatClockMs(avgMs) : '—' },
          { label: 'Fastest', value: fastestMs !== null ? formatClockMs(fastestMs) : '—' },
        ]}
      />

      {run.paceChart !== null && <RunPaceCard chartData={run.paceChart} />}

      <ConfigSection title="Breakdown" description="How each puzzle in this run ended.">
        <div className="rounded-md border">
          <Table>
            <TableBody>
              {(
                [
                  ['Solved', run.solvedCount],
                  ['Solved with retries', run.solvedWithRetriesCount],
                  ['Failed', run.failedCount],
                  ['Remaining', run.inProgressCount],
                  ['Total', run.totalItems],
                ] as [string, number][]
              ).map(([label, count]) => (
                <TableRow key={label}>
                  <TableCell className="text-sm">{label}</TableCell>
                  <TableCell className="text-right tabular-nums text-sm">{formatNumber(count)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </ConfigSection>

    </div>
  )
}

function ConfigureTab({
  run,
  participation,
  isOwner,
}: {
  run: Run
  participation: Training | null
  isOwner: boolean
}): React.ReactElement {
  const runTarget = participation?.runTargets.find((t) => t.runIndex === run.runIndex)
  const [goal, setGoal] = useState<Goal>(() => goalFromTarget(runTarget))
  const [saving, setSaving] = useState(false)

  const [syncedTarget, setSyncedTarget] = useState(runTarget)
  if (syncedTarget !== runTarget) {
    setSyncedTarget(runTarget)
    setGoal(goalFromTarget(runTarget))
  }

  const save = async (g: Goal): Promise<void> => {
    if (saving) return
    setSaving(true)
    try {
      await api.training.setRunTarget(run.trainingId, run.runIndex, {
        targetAccuracy: g.accuracy,
        targetMinSolveSeconds: g.minSeconds,
        targetMaxSolveSeconds: g.maxSeconds,
      })
      toast.success('Targets saved', { description: 'Your goals for this run have been updated.' })
    } catch {
    } finally {
      setSaving(false)
    }
  }

  return (
    <GoalFields
      value={goal}
      onChange={setGoal}
      onCommit={(g) => void save(g)}
      disabled={run.status !== 'active' || saving || !isOwner}
    />
  )
}

export function RunPage(): React.ReactElement | null {
  const { user, loading: authLoading } = useAuth()
  const navigate = useNavigate()
  const { runId: runIdStr } = useParams({ from: '/app/app-shell/runs/$runId' })
  const runId = parseInt(runIdStr, 10)

  const [run, setRun] = useState<Run | null>(null)
  const [participation, setParticipation] = useState<Training | null>(null)
  const [pageLoading, setPageLoading] = useState(true)
  const runTrainingId = run?.trainingId
  const breadcrumbParents = useMemo(
    () =>
      participation && runTrainingId !== undefined
        ? [{ label: trainingName(participation), to: `/app/training/${runTrainingId}` }]
        : undefined,
    [participation, runTrainingId],
  )
  useSetBreadcrumbTitle(run ? runName(run.runIndex) : undefined, breadcrumbParents, 'Run')
  const trainingStatus = useTrainingDetailStatus(run?.status === 'active' ? run.trainingId : null)

  useEffect(() => {
    if (!authLoading && !user) {
      void navigate({ to: '/' })
    }
  }, [user, authLoading, navigate])

  useEffect(() => {
    if (!user) return
    api.runs.get(runId)
      .then((fetchedRun) => {
        setRun(fetchedRun)
        api.training
          .get(fetchedRun.trainingId)
          .then(setParticipation)
          .catch(ignoreHandledError)
      })
      .catch(ignoreHandledError)
      .finally(() => { setPageLoading(false); })
  }, [runId, user])

  if (authLoading || !user) return null

  if (pageLoading) {
    return (
      <PageWrapper>
        <p className="text-sm text-muted-foreground">Loading…</p>
      </PageWrapper>
    )
  }

  if (!run) {
    return (
      <PageWrapper>
        <p className="text-sm text-muted-foreground">Run not found.</p>
      </PageWrapper>
    )
  }

  if (!participation) {
    return (
      <PageWrapper>
        <p className="text-sm text-muted-foreground">Loading…</p>
      </PageWrapper>
    )
  }

  const isOwner = participation.owner.id === user.id

  return (
    <RunTabs
      p={{
        run,
        training: participation,
        status: runHeaderStatus(run.status, trainingStatus?.state ?? null),
        isOwner,
        goals: <ConfigureTab run={run} participation={participation} isOwner={isOwner} />,
        overview: <InsightsTab run={run} />,
        puzzles: <RunTrainingItemTable runId={runId} runIdStr={runIdStr} isActive={run.status === 'active'} />,
      }}
    />
  )
}
