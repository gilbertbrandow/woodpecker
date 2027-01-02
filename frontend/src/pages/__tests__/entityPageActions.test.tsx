import type * as React from 'react'
import { describe, expect, it, vi, beforeEach } from 'vitest'
import type * as ReactRouter from '@tanstack/react-router'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { TooltipProvider } from '../../components/ui/tooltip'
import { SubsetTabs, type SubsetTabsProps } from '../SubsetTabs'
import { ScheduleTabs, type ScheduleTabsProps } from '../ScheduleTabs'
import { TrainingTabs, type TrainingTabsProps } from '../TrainingTabs'
import { RunTabs, type RunTabsProps } from '../RunTabs'
import type { Run, Schedule, Subset, Training, UserRef } from '../../lib/api'

vi.mock('@tanstack/react-router', async (importOriginal) => {
  const actual = await importOriginal<typeof ReactRouter>()
  return {
    ...actual,
    Link: ({ children, className }: { children?: React.ReactNode; className?: string }) => (
      <a href="/" className={className}>{children}</a>
    ),
  }
})

const owner: UserRef = { id: 1, displayName: 'Simon', avatarUrl: null, isPresent: false, countryCode: null }
const noop = (): Promise<boolean> => Promise.resolve(true)

beforeEach(() => {
  Element.prototype.scrollBy = vi.fn()
})

function show(ui: React.ReactElement): void {
  render(<TooltipProvider>{ui}</TooltipProvider>)
}

function tabBar(): HTMLElement {
  const bar = screen.getByRole('tablist').closest('.sticky')
  if (!(bar instanceof HTMLElement)) throw new Error('no tab bar')
  return bar
}

function primaryLabel(): string | null {
  const actions = [...within(tabBar()).queryAllByRole('button'), ...within(tabBar()).queryAllByRole('link')]
    .filter((el) => !/^(More actions|Scroll left|Scroll right)$/.test(el.getAttribute('aria-label') ?? ''))
  return actions.at(0)?.textContent ?? null
}

function overflowLabels(): string[] {
  const trigger = within(tabBar()).queryByRole('button', { name: 'More actions' })
  if (trigger === null) return []
  fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false, pointerType: 'mouse' })
  return screen.getAllByRole('menuitem').map((item) => item.textContent)
}

function subset(over: Partial<Subset> = {}): Subset {
  return { id: 7, name: 'Forks', status: 'draft', puzzleCount: 200, config: null, createdAt: '2027-01-01T10:00:00Z', lockedAt: null, ownedBy: owner, ...over }
}

function subsetProps(over: Partial<SubsetTabsProps> = {}): SubsetTabsProps {
  return {
    subset: subset(), locked: false, isOwn: true, total: 0, isBusy: false, isFilling: false, isFull: false, primary: 'fill',
    save: noop, saveAndFill: () => Promise.resolve(), lock: noop, clear: noop, remove: noop,
    configEditor: null, stats: null, puzzles: null, usedBy: null, ...over,
  }
}

describe('subset page actions', () => {
  it('a fresh draft fills, and can only be deleted', () => {
    show(<SubsetTabs p={subsetProps()} />)
    expect(primaryLabel()).toBe('Fill')
    expect(overflowLabels()).toEqual(['Clear puzzles', 'Delete draft'])
    expect(screen.getByRole('menuitem', { name: 'Clear puzzles' })).toHaveAttribute('data-disabled')
  })

  it('an edited draft saves and fills, or only saves when full', () => {
    const { unmount } = render(<TooltipProvider><SubsetTabs p={subsetProps({ primary: 'save' })} /></TooltipProvider>)
    expect(primaryLabel()).toBe('Save and fill')
    unmount()
    show(<SubsetTabs p={subsetProps({ primary: 'save', isFull: true, total: 200 })} />)
    expect(primaryLabel()).toBe('Save')
  })

  it('a filled draft locks', () => {
    show(<SubsetTabs p={subsetProps({ primary: 'lock', total: 200, isFull: true })} />)
    expect(primaryLabel()).toBe('Lock subset')
  })

  it('a locked subset offers a schedule and nothing else', () => {
    show(<SubsetTabs p={subsetProps({ subset: subset({ status: 'locked', lockedAt: '2027-01-02T10:00:00Z' }), locked: true, primary: 'schedule', total: 200 })} />)
    expect(primaryLabel()).toBe('Create schedule')
    expect(overflowLabels()).toEqual([])
  })

  it("someone else's draft offers nothing", () => {
    show(<SubsetTabs p={subsetProps({ isOwn: false, primary: null })} />)
    expect(primaryLabel()).toBeNull()
    expect(overflowLabels()).toEqual([])
  })
})

function schedule(over: Partial<Schedule> = {}): Schedule {
  return { id: 3, name: 'Tactics', description: null, subsetId: 7, status: 'draft', config: null, totalHours: 0, createdBy: owner, createdAt: '2027-01-01T10:00:00Z', lockedAt: null, ...over }
}

function scheduleProps(over: Partial<ScheduleTabsProps> = {}): ScheduleTabsProps {
  return {
    schedule: schedule(), subset: null, locked: false, isOwn: true, isDirty: false, isSaving: false, canLock: true,
    myTrainingId: undefined, activeRun: null, enrolling: false, onEnroll: vi.fn(), onSave: vi.fn(), lock: noop, remove: noop,
    configuration: null, plan: null, leaderboard: null, trainings: null, ...over,
  }
}

describe('schedule page actions', () => {
  it('an edited draft saves', () => {
    show(<ScheduleTabs p={scheduleProps({ isDirty: true })} />)
    expect(primaryLabel()).toBe('Save')
    expect(overflowLabels()).toEqual(['Delete draft'])
  })

  it('a saved draft locks, once it has a run', () => {
    show(<ScheduleTabs p={scheduleProps({ canLock: false })} />)
    const lock = within(tabBar()).getByRole('button', { name: 'Lock schedule' })
    expect(lock).toHaveAttribute('aria-disabled', 'true')
  })

  it('a locked schedule starts a training', () => {
    show(<ScheduleTabs p={scheduleProps({ schedule: schedule({ status: 'locked' }), locked: true, myTrainingId: null })} />)
    expect(primaryLabel()).toBe('Start training')
    expect(within(tabBar()).getByRole('button', { name: 'Start training' })).not.toHaveAttribute('aria-disabled', 'true')
    expect(overflowLabels()).toEqual([])
  })

  it('an active run elsewhere blocks starting, and says where', () => {
    show(<ScheduleTabs p={scheduleProps({ schedule: schedule({ status: 'locked' }), locked: true, myTrainingId: null, activeRun: { runId: 9, scheduleName: 'Endgames', runIndex: 0 } })} />)
    const start = within(tabBar()).getByRole('button', { name: 'Start training' })
    expect(start).toHaveAttribute('aria-disabled', 'true')
    fireEvent.focus(start)
    expect(screen.getAllByText('Finish or abort your run in "Endgames" first.')).not.toHaveLength(0)
  })

  it('a locked schedule you train links to your training', () => {
    show(<ScheduleTabs p={scheduleProps({ schedule: schedule({ status: 'locked' }), locked: true, myTrainingId: 12 })} />)
    expect(primaryLabel()).toBe('My training')
  })
})

function training(over: Partial<Training> = {}): Training {
  return {
    id: 12, scheduleId: 3, status: 'in_progress', startedAt: '2027-01-01T10:00:00Z', completedAt: null, abortedAt: null, owner, runTargets: [],
    schedule: {
      id: 3, name: 'Tactics', description: null, status: 'locked', totalHours: 240, runCount: 5, runs: [], puzzleOrder: null,
      createdBy: owner, subset: { id: 7, name: 'Forks', puzzleCount: 200 },
    },
    ...over,
  }
}

function trainingProps(over: Partial<TrainingTabsProps> = {}): TrainingTabsProps {
  return {
    training: training(), status: 'in_progress', isOwner: true, hasStartedRuns: true, next: null,
    onStartRun: vi.fn(), abort: noop, goalPlan: null, overview: null, runs: null, performance: null, ...over,
  }
}

describe('training page actions', () => {
  it('an active run continues, and the training can be aborted', () => {
    show(<TrainingTabs p={trainingProps({ next: { kind: 'continue', runId: 4 } })} />)
    expect(primaryLabel()).toBe('Continue run')
    expect(overflowLabels()).toEqual(['Abort training'])
  })

  it('between runs the next run starts, early during a break', () => {
    const onStartRun = vi.fn()
    show(<TrainingTabs p={trainingProps({ next: { kind: 'start', runIndex: 1, early: true, starting: false }, onStartRun })} />)
    fireEvent.click(within(tabBar()).getByRole('button', { name: 'Start run early' }))
    expect(onStartRun).toHaveBeenCalledWith(1)
  })

  it('an ended training offers nothing, an aborted one a new training', () => {
    const { unmount } = render(<TooltipProvider><TrainingTabs p={trainingProps({ training: training({ status: 'completed', completedAt: '2027-02-01T10:00:00Z' }), status: 'completed' })} /></TooltipProvider>)
    expect(primaryLabel()).toBeNull()
    expect(overflowLabels()).toEqual([])
    unmount()
    show(<TrainingTabs p={trainingProps({ training: training({ status: 'aborted', abortedAt: '2027-02-01T10:00:00Z' }), status: 'aborted' })} />)
    expect(primaryLabel()).toBe('New training')
    expect(overflowLabels()).toEqual([])
  })

  it("someone else's training offers nothing", () => {
    show(<TrainingTabs p={trainingProps({ isOwner: false, next: { kind: 'continue', runId: 4 } })} />)
    expect(primaryLabel()).toBeNull()
    expect(overflowLabels()).toEqual([])
  })
})

function run(over: Partial<Run> = {}): Run {
  return {
    id: 4, trainingId: 12, runIndex: 0, status: 'active', startedAt: '2027-01-01T10:00:00Z', completedAt: null, abortedAt: null,
    totalItems: 200, solvedCount: 0, solvedWithRetriesCount: 0, failedCount: 0, inProgressCount: 0,
    avgSolveTimeMs: null, fastestSolveTimeMs: null, currentRunTrainingItemId: null, paceChart: null, ...over,
  }
}

function runProps(over: Partial<RunTabsProps> = {}): RunTabsProps {
  return { run: run(), training: training(), status: 'ahead', isOwner: true, goals: null, overview: null, puzzles: null, ...over }
}

describe('run page actions', () => {
  it('an active run continues', () => {
    show(<RunTabs p={runProps()} />)
    expect(primaryLabel()).toBe('Continue run')
    expect(overflowLabels()).toEqual([])
  })

  it('an ended run offers nothing', () => {
    show(<RunTabs p={runProps({ run: run({ status: 'completed', completedAt: '2027-01-05T10:00:00Z' }), status: 'completed' })} />)
    expect(primaryLabel()).toBeNull()
  })
})
