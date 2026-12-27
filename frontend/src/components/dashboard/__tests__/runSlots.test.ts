import { describe, expect, it } from 'vitest'
import type { RunSlot, RunStatus } from '../../../lib/api'
import { buildRunSlots } from '../runSlots'

function run(runIndex: number, status: RunStatus, id: number | null = runIndex + 100): RunSlot {
  return {
    id,
    trainingId: 1,
    runIndex,
    status,
    scheduledStartAt: null,
    startedAt: null,
    completedAt: null,
    abortedAt: null,
    totalItems: null,
    solvedCount: null,
    solvedWithRetriesCount: null,
    failedCount: null,
    inProgressCount: null,
    avgSolveTimeMs: null,
    fastestSolveTimeMs: null,
    currentRunTrainingItemId: null,
    paceChart: null,
  }
}

describe('buildRunSlots', () => {
  it('fills every scheduled run, marking only existing runs selectable', () => {
    expect(buildRunSlots([run(0, 'completed'), run(1, 'active')], 3)).toEqual([
      { runIndex: 0, selectable: true, runId: 100, status: 'completed' },
      { runIndex: 1, selectable: true, runId: 101, status: 'active' },
      { runIndex: 2, selectable: false, runId: null, status: null },
    ])
  })

  it('leaves out aborted runs', () => {
    expect(buildRunSlots([run(0, 'aborted'), run(1, 'active')], 2)).toEqual([
      { runIndex: 0, selectable: false, runId: null, status: null },
      { runIndex: 1, selectable: true, runId: 101, status: 'active' },
    ])
  })

  it('extends past the run count when runs go beyond it', () => {
    expect(buildRunSlots([run(3, 'active')], 2)).toHaveLength(4)
  })

  it('offers a selectable first run when there are no runs yet', () => {
    expect(buildRunSlots([], 0)).toEqual([{ runIndex: 0, selectable: true, runId: null, status: null }])
    expect(buildRunSlots([run(0, 'aborted')], 2)).toEqual([
      { runIndex: 0, selectable: true, runId: null, status: null },
      { runIndex: 1, selectable: false, runId: null, status: null },
    ])
  })
})
