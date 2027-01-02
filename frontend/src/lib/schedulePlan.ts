import type { ScheduleRunDef } from './api'

const HOURS_PER_DAY = 24

export interface PlanDay {
  date: Date
  puzzles: number
  runIndexes: number[]
  runStart: boolean
}

export function schedulePlan(runs: ScheduleRunDef[], puzzleCount: number, start: Date): PlanDay[] {
  const totalHours = runs.reduce((sum, r) => sum + r.target_hours + r.break_after_hours, 0)
  const first = new Date(start.getFullYear(), start.getMonth(), start.getDate())
  const days: PlanDay[] = Array.from({ length: Math.ceil(totalHours / HOURS_PER_DAY) }, (_, i) => ({
    date: new Date(first.getFullYear(), first.getMonth(), first.getDate() + i),
    puzzles: 0,
    runIndexes: [],
    runStart: false,
  }))

  let cursor = 0
  runs.forEach((run, runIndex) => {
    const end = cursor + run.target_hours
    const perHour = run.target_hours > 0 ? puzzleCount / run.target_hours : 0
    for (let day = Math.floor(cursor / HOURS_PER_DAY); day * HOURS_PER_DAY < end; day++) {
      const overlap = Math.min(end, (day + 1) * HOURS_PER_DAY) - Math.max(cursor, day * HOURS_PER_DAY)
      const planDay = days.at(day)
      if (planDay === undefined || overlap <= 0) continue
      if (day === Math.floor(cursor / HOURS_PER_DAY)) planDay.runStart = true
      planDay.puzzles += perHour * overlap
      planDay.runIndexes.push(runIndex)
    }
    cursor = end + run.break_after_hours
  })
  return days
}

export function runPaces(runs: ScheduleRunDef[], puzzleCount: number): number[] {
  return runs.map((r) => (r.target_hours > 0 ? (puzzleCount * HOURS_PER_DAY) / r.target_hours : 0))
}

export function paceShade(pace: number, paces: number[], shades: number): number {
  const distinct = [...new Set(paces.filter((p) => p > 0))].sort((a, b) => a - b)
  if (distinct.length <= 1) return Math.floor((shades - 1) / 2)
  const rank = distinct.indexOf(pace)
  return Math.round((Math.max(0, rank) * (shades - 1)) / (distinct.length - 1))
}
