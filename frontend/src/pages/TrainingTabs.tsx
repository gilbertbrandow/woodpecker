import type * as React from 'react'
import { useState } from 'react'
import { Play } from 'lucide-react'
import { ConfigSection, EmptyState, EntityPage, configurationTab, type EntityAction, type EntityTab } from '../components/entity/EntityPage'
import type { DatedVerb, EntityIdentity } from '../components/entity/EntityHeader'
import { scheduleBasic, subsetBasic } from '../components/entity/entityBasics'
import { abortTrainingAction, continueRunAction, newTrainingAction } from '../components/entity/entityActions'
import type { StatusValue } from '../components/StatusBadge'
import type { Training } from '../lib/api'
import { PROGRESS_TITLE, trainingName } from '../lib/progressCopy'

export type TrainingNextStep =
  | { kind: 'continue'; runId: number }
  | { kind: 'start'; runIndex: number; early: boolean; starting: boolean }
  | null

export interface TrainingTabsProps {
  training: Training
  status: StatusValue
  isOwner: boolean
  hasStartedRuns: boolean
  next: TrainingNextStep
  onStartRun: (runIndex: number) => void
  abort: () => Promise<boolean>
  goalPlan: React.ReactNode
  overview: React.ReactNode
  runs: React.ReactNode
  performance: React.ReactNode
}

type TabKey = 'configuration' | 'overview' | 'runs'

function primaryAction(p: TrainingTabsProps): EntityAction | null {
  if (!p.isOwner) return null
  if (p.training.status === 'aborted') {
    return newTrainingAction()
  }
  if (p.next === null) return null
  if (p.next.kind === 'continue') return continueRunAction(p.next.runId)
  const { runIndex, early, starting } = p.next
  return {
    label: early ? 'Start run early' : 'Start run',
    icon: Play,
    pending: starting,
    onSelect: () => { p.onStartRun(runIndex) },
  }
}

function dated(t: Training): { verb: DatedVerb; iso: string } {
  if (t.completedAt !== null) return { verb: 'Completed', iso: t.completedAt }
  if (t.abortedAt !== null) return { verb: 'Aborted', iso: t.abortedAt }
  return { verb: 'Started', iso: t.startedAt }
}

export function trainingIdentity(t: Training, status: StatusValue): EntityIdentity {
  return {
    concept: 'Training',
    title: trainingName(t),
    status,
    creator: t.owner,
    dated: dated(t),
    basics: [subsetBasic(t.schedule.subset.id, t.schedule.subset.name, t.schedule.subset.puzzleCount), scheduleBasic(t.schedule.id, t.schedule.name)],
  }
}

export function TrainingTabs({ p }: { p: TrainingTabsProps }): React.ReactElement {
  const [chosen, setChosen] = useState<TabKey>('overview')
  const t = p.training

  const tabs: EntityTab<TabKey>[] = [
    configurationTab({
      locked: t.status === 'completed' || t.status === 'aborted',
      title: 'Goal plan',
      description: 'Accuracy and solve-time goals for every run, planned up front. Each run page shows and edits the same goals.',
      lockedMessage: 'This training is over, so its goal plan can no longer change.',
      content: p.goalPlan,
    }),
    {
      key: 'overview',
      label: 'Overview',
      title: PROGRESS_TITLE,
      description: 'Your current run, your pace against the schedule, and how you improve run by run.',
      content: (
        <div className="flex flex-col gap-8">
          {p.overview}
          <ConfigSection
            title="Run by run"
            description="Accuracy and solve time for each run. The Woodpecker Method works when both get better each pass."
          >
            {p.hasStartedRuns
              ? p.performance
              : <EmptyState icon={<Play />} title="No runs yet" description="Accuracy and solve time per run show up here once you have played your first run." />}
          </ConfigSection>
        </div>
      ),
    },
    {
      key: 'runs',
      label: 'Runs',
      title: 'All runs',
      description: 'Every run in this training, one pass through the whole subset each. Open a run to see its puzzles.',
      content: p.runs,
    },
  ]

  return (
    <EntityPage
      identity={trainingIdentity(t, p.status)}
      tabs={tabs}
      tab={chosen}
      onTabChange={setChosen}
      primary={primaryAction(p)}
      overflow={p.isOwner && t.status === 'in_progress' ? [abortTrainingAction(p.abort)] : undefined}
    />
  )
}
