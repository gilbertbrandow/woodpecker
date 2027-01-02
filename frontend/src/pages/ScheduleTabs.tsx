import type * as React from 'react'
import { useState } from 'react'
import { Lock, Save } from 'lucide-react'
import { EmptyState, EntityPage, configurationTab, type EntityAction, type EntityTab } from '../components/entity/EntityPage'
import { subsetBasic } from '../components/entity/entityBasics'
import { deleteDraftAction, lockAction, myTrainingAction, startTrainingAction } from '../components/entity/entityActions'
import type { ActiveRun, Schedule, Subset } from '../lib/api'

export interface ScheduleTabsProps {
  schedule: Schedule
  subset: Subset | null
  locked: boolean
  isOwn: boolean
  isDirty: boolean
  isSaving: boolean
  canLock: boolean
  myTrainingId: number | null | undefined
  activeRun: ActiveRun | null
  enrolling: boolean
  onEnroll: () => void
  onSave: () => void
  lock: () => Promise<boolean>
  remove: () => Promise<boolean>
  configuration: React.ReactNode
  plan: React.ReactNode
  leaderboard: React.ReactNode
  trainings: React.ReactNode
}

type TabKey = 'configuration' | 'overview' | 'leaderboard' | 'trainings'

function primaryAction(p: ScheduleTabsProps): EntityAction | null {
  if (p.locked) {
    if (p.myTrainingId === undefined) return null
    if (p.myTrainingId === null) return startTrainingAction(p.onEnroll, p.enrolling, p.activeRun)
    return myTrainingAction(p.myTrainingId)
  }
  if (!p.isOwn) return null
  if (p.isDirty) return { label: 'Save', icon: Save, pending: p.isSaving, onSelect: p.onSave }
  return { ...lockAction('Schedule', p.lock, p.canLock ? null : 'Add at least one run first.'), pending: p.isSaving }
}

function NotInUseYet({ title }: { title: string }): React.ReactElement {
  return (
    <EmptyState
      icon={<Lock />}
      title={title}
      description="Only locked schedules can be trained. Lock this draft when you are happy with its configuration, and anyone can start training it."
    />
  )
}

export function ScheduleTabs({ p }: { p: ScheduleTabsProps }): React.ReactElement {
  const [chosen, setChosen] = useState<TabKey>(p.locked ? 'overview' : 'configuration')

  const tabs: EntityTab<TabKey>[] = [
    configurationTab({
      locked: p.locked,
      title: 'How the training is paced',
      description: 'How many runs there are, how long each one lasts, and what happens to puzzles you fail.',
      content: p.configuration,
    }),
    {
      key: 'overview',
      label: 'Overview',
      title: 'The plan',
      description: 'What this schedule asks of you: the total effort, and how many puzzles a day it takes to finish each run on time.',
      content: p.plan,
    },
    {
      key: 'leaderboard',
      label: 'Leaderboard',
      title: 'Leaderboard',
      description: 'The best runs by anyone who has trained this schedule.',
      content: p.locked ? p.leaderboard : <NotInUseYet title="No runs yet" />,
    },
    {
      key: 'trainings',
      label: 'Trainings',
      title: 'All trainings',
      description: 'Everyone who has trained or is training this schedule.',
      content: p.locked ? p.trainings : <NotInUseYet title="Not in use yet" />,
    },
  ]

  return (
    <EntityPage
      identity={{
        concept: 'Schedule',
        title: p.schedule.name,
        status: p.schedule.status,
        creator: p.schedule.createdBy,
        dated: p.schedule.lockedAt !== null ? { verb: 'Locked', iso: p.schedule.lockedAt } : { verb: 'Created', iso: p.schedule.createdAt },
        basics: p.subset === null ? [] : [subsetBasic(p.subset.id, p.subset.name, p.subset.puzzleCount)],
      }}
      tabs={tabs}
      tab={chosen}
      onTabChange={setChosen}
      primary={primaryAction(p)}
      overflow={p.isOwn && !p.locked ? [deleteDraftAction(p.remove)] : undefined}
    />
  )
}
