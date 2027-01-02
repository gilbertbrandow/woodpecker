import type * as React from 'react'
import { useState } from 'react'
import { Layers, Loader2, Lock, PencilLine, Save } from 'lucide-react'
import { SubsetProfile } from '../components/subsets/SubsetProfile'
import { EmptyState, EntityPage, configurationTab, type EntityAction, type EntityTab } from '../components/entity/EntityPage'
import { clearPuzzlesAction, createScheduleAction, deleteDraftAction, lockAction } from '../components/entity/entityActions'
import type { Subset, SubsetStats } from '../lib/api'
import type { PrimaryAction } from '../components/subsets/subsetActionState'

export interface SubsetTabsProps {
  subset: Subset
  locked: boolean
  isOwn: boolean
  total: number
  isBusy: boolean
  isFilling: boolean
  isFull: boolean
  primary: PrimaryAction
  save: () => Promise<boolean>
  saveAndFill: () => Promise<void>
  lock: () => Promise<boolean>
  clear: () => Promise<boolean>
  remove: () => Promise<boolean>
  configEditor: React.ReactNode
  stats: SubsetStats | null
  puzzles: React.ReactNode
  usedBy: React.ReactNode
}

type TabKey = 'configuration' | 'overview' | 'puzzles' | 'schedules'

function primaryAction(p: SubsetTabsProps, onFill: () => void): EntityAction | null {
  if (p.locked) return createScheduleAction(p.subset.id)
  if (!p.isOwn) return null
  const fill = (): void => {
    onFill()
    void p.saveAndFill()
  }
  switch (p.primary) {
    case 'save':
      return p.isFull
        ? { label: 'Save', icon: Save, pending: p.isBusy, onSelect: () => { void p.save() } }
        : { label: 'Save and fill', icon: Layers, pending: p.isBusy, onSelect: fill }
    case 'fill':
      return { label: 'Fill', icon: Layers, pending: p.isBusy, onSelect: fill }
    case 'lock':
      return { ...lockAction('Subset', p.lock), pending: p.isBusy }
    case 'schedule':
    case null:
      return null
  }
}

function NoPuzzlesYet({ p, title, onConfigure }: { p: SubsetTabsProps; title: string; onConfigure: () => void }): React.ReactElement {
  if (p.isFilling) {
    return <EmptyState icon={<Loader2 className="animate-spin" />} title="Filling…" description="Sampling puzzles that match the configuration." />
  }
  return (
    <EmptyState
      icon={<PencilLine />}
      title={title}
      description="This subset is still a draft. Set it up in Configuration, then fill it with puzzles."
      goTo={p.isOwn ? { tab: 'Configuration', onSelect: onConfigure } : undefined}
    />
  )
}

function UsageTab({ p, onConfigure }: { p: SubsetTabsProps; onConfigure: () => void }): React.ReactElement {
  if (p.locked) return <>{p.usedBy}</>
  const empty = p.total === 0
  return (
    <EmptyState
      icon={<Lock />}
      title="Not in use yet"
      description={
        empty
          ? 'Only locked subsets can be trained. Fill this draft with puzzles first, then lock it.'
          : 'Only locked subsets can be trained. Lock this draft when you are happy with its puzzles, and schedules can be built on it.'
      }
      goTo={p.isOwn && empty ? { tab: 'Configuration', onSelect: onConfigure } : undefined}
    />
  )
}

export function SubsetTabs({ p }: { p: SubsetTabsProps }): React.ReactElement {
  const [chosen, setChosen] = useState<TabKey>(p.locked || p.total > 0 ? 'overview' : 'configuration')
  const configure = (): void => { setChosen('configuration') }
  const hasPuzzles = p.total > 0 && !p.isFilling

  const tabs: EntityTab<TabKey>[] = [
    configurationTab({
      locked: p.locked,
      title: 'How the puzzles are picked',
      description: 'Which puzzles qualify and in what mix: the share of each puzzle type, ratings, themes, openings, and subsets to include or exclude.',
      content: p.configEditor,
    }),
    {
      key: 'overview',
      label: 'Overview',
      title: "What's inside",
      description: 'The puzzles broken down by type, with their ratings, themes and openings.',
      content: hasPuzzles && p.stats !== null ? <SubsetProfile stats={p.stats} /> : <NoPuzzlesYet p={p} title="Nothing to show yet" onConfigure={configure} />,
    },
    {
      key: 'puzzles',
      label: 'Puzzles',
      title: 'All puzzles',
      description: 'Every puzzle in this subset.',
      content: hasPuzzles ? p.puzzles : <NoPuzzlesYet p={p} title="No puzzles yet" onConfigure={configure} />,
    },
    {
      key: 'schedules',
      label: 'Schedules',
      title: 'All schedules',
      description: 'Every schedule that trains this subset. Train one of them, or build your own.',
      content: <UsageTab p={p} onConfigure={configure} />,
    },
  ]

  return (
    <EntityPage
      identity={{
        concept: 'Subset',
        title: p.subset.name,
        status: p.subset.status,
        creator: p.subset.ownedBy,
        dated: p.subset.lockedAt !== null ? { verb: 'Locked', iso: p.subset.lockedAt } : { verb: 'Created', iso: p.subset.createdAt },
        puzzles: { held: p.total, target: p.subset.puzzleCount },
        basics: [],
      }}
      tabs={tabs}
      tab={chosen}
      onTabChange={setChosen}
      primary={primaryAction(p, () => { setChosen('overview') })}
      overflow={
        p.isOwn && !p.locked
          ? [clearPuzzlesAction(p.clear, p.total === 0 ? 'There are no puzzles to clear.' : null), deleteDraftAction(p.remove)]
          : undefined
      }
    />
  )
}
