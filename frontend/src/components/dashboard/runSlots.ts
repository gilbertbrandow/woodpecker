import type { DashboardRunSlot, RunSlot } from '../../lib/api'

export function buildRunSlots(runs: RunSlot[], runCount: number): DashboardRunSlot[] {
  const nonAborted = runs.filter((r) => r.status !== 'aborted')
  const byIndex = new Map(nonAborted.map((r) => [r.runIndex, r]))
  const hasNoRuns = nonAborted.length === 0
  const totalSlots = Math.max(runCount, hasNoRuns ? 1 : Math.max(...nonAborted.map((r) => r.runIndex)) + 1)
  return Array.from({ length: totalSlots }, (_, i) => {
    const run = byIndex.get(i)
    if (run) return { runIndex: i, selectable: true, runId: run.id, status: run.status }
    const isVirtualRun1 = hasNoRuns && i === 0
    return { runIndex: i, selectable: isVirtualRun1, runId: null, status: null }
  })
}
