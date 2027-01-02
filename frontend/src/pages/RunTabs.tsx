import type * as React from 'react'
import { useState } from 'react'
import { EntityPage, configurationTab, type EntityTab } from '../components/entity/EntityPage'
import type { DatedVerb } from '../components/entity/EntityHeader'
import { scheduleBasic, subsetBasic, trainingBasic } from '../components/entity/entityBasics'
import { continueRunAction } from '../components/entity/entityActions'
import type { StatusValue } from '../components/StatusBadge'
import type { Run, Training } from '../lib/api'
import { PROGRESS_TITLE, runOfTotal } from '../lib/progressCopy'

export interface RunTabsProps {
  run: Run
  training: Training
  status: StatusValue
  isOwner: boolean
  goals: React.ReactNode
  overview: React.ReactNode
  puzzles: React.ReactNode
}

type TabKey = 'configuration' | 'overview' | 'puzzles'

function dated(run: Run): { verb: DatedVerb; iso: string } {
  if (run.completedAt !== null) return { verb: 'Completed', iso: run.completedAt }
  if (run.abortedAt !== null) return { verb: 'Aborted', iso: run.abortedAt }
  return { verb: 'Started', iso: run.startedAt }
}

export function RunTabs({ p }: { p: RunTabsProps }): React.ReactElement {
  const { run, training } = p
  const [chosen, setChosen] = useState<TabKey>('overview')
  const active = run.status === 'active'

  const tabs: EntityTab<TabKey>[] = [
    configurationTab({
      locked: !active,
      title: 'Goals',
      description: 'Optional targets for this run: how accurate to be, and how long to spend on each puzzle. Changes save as you drag.',
      lockedMessage: 'This run is over, so its goals can no longer change.',
      content: p.goals,
    }),
    {
      key: 'overview',
      label: 'Overview',
      title: PROGRESS_TITLE,
      description: 'Accuracy, completion and solve times so far, and your pace against the schedule.',
      content: p.overview,
    },
    {
      key: 'puzzles',
      label: 'Puzzles',
      title: 'All puzzles',
      description: 'Every puzzle in this run, in the order you get them.',
      content: p.puzzles,
    },
  ]

  return (
    <EntityPage
      identity={{
        concept: 'Run',
        title: runOfTotal(run.runIndex, training.schedule.runCount),
        status: p.status,
        creator: training.owner,
        dated: dated(run),
        basics: [
          subsetBasic(training.schedule.subset.id, training.schedule.subset.name, training.schedule.subset.puzzleCount),
          scheduleBasic(training.schedule.id, training.schedule.name),
          trainingBasic(training),
        ],
      }}
      tabs={tabs}
      tab={chosen}
      onTabChange={setChosen}
      primary={active && p.isOwner ? continueRunAction(run.id) : null}
    />
  )
}
