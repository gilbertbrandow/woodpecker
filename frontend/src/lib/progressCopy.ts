import { formatNumber } from './utils'

export const PROGRESS_TITLE = 'Progress'

export const RESOLVED_AGAINST_SCHEDULE = 'Puzzles resolved against the schedule'

export function runName(runIndex: number): string {
  return `Run ${runIndex + 1}`
}

export function runOfTotal(runIndex: number, runCount: number): string {
  return `${runName(runIndex)} of ${runCount}`
}

export function resolvedOf(resolved: number, total: number): string {
  return `${formatNumber(resolved)} / ${formatNumber(total)} puzzles resolved`
}

export function trainingName(training: { schedule: { name: string } }): string {
  return training.schedule.name
}
