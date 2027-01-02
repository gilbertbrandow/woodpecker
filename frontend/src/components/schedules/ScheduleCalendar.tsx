import type * as React from 'react'
import { useMemo, useState } from 'react'
import type { ScheduleRunDef } from '../../lib/api'
import { CONCEPT_ICONS } from '../../lib/icons'
import { runName } from '../../lib/progressCopy'
import { paceShade, runPaces, schedulePlan, type PlanDay } from '../../lib/schedulePlan'
import { Popover, PopoverContent, PopoverTrigger } from '../ui/popover'
import { ROWS_ATTR, SideScroll } from '../ui/side-scroll'
import { cn } from '../../lib/utils'

const DAYS_PER_WEEK = 7

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

const PACE_CLASSES = [
  'bg-blue-100 text-blue-950 dark:bg-blue-950 dark:text-white',
  'bg-blue-200 text-blue-950 dark:bg-blue-900 dark:text-white',
  'bg-blue-300 text-blue-950 dark:bg-blue-800 dark:text-white',
  'bg-blue-400 text-blue-950 dark:bg-blue-700 dark:text-white',
  'bg-blue-500 text-white dark:bg-blue-600 dark:text-white',
  'bg-blue-600 text-white dark:bg-blue-500 dark:text-white',
  'bg-blue-700 text-white dark:bg-blue-400 dark:text-white',
] as const

const REST_CLASS = 'border border-dashed border-muted-foreground/40'
const RunIcon = CONCEPT_ICONS.Run

interface Cell {
  date: Date
  plan: PlanDay | null
}

interface Week {
  key: number
  cells: Cell[]
  month: string | null
}

function mondayIndex(date: Date): number {
  return (date.getDay() + 6) % DAYS_PER_WEEK
}

function addDays(date: Date, n: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + n)
}

function monthLabel(date: Date): string {
  return date.toLocaleDateString(undefined, { month: 'short' })
}

function weeksOf(days: PlanDay[]): Week[] {
  const first = days.at(0)
  if (first === undefined) return []
  const gridStart = addDays(first.date, -mondayIndex(first.date))
  const offset = mondayIndex(first.date)
  const weekCount = Math.ceil((offset + days.length) / DAYS_PER_WEEK)
  let lastMonth = -1
  return Array.from({ length: weekCount }, (_, w) => {
    const cells = Array.from({ length: DAYS_PER_WEEK }, (_, d) => {
      const index = w * DAYS_PER_WEEK + d - offset
      return { date: addDays(gridStart, w * DAYS_PER_WEEK + d), plan: index < 0 ? null : (days.at(index) ?? null) }
    })
    const firstInPlan = cells.find((c) => c.plan !== null && (w === 0 || c.date.getDate() === 1)) ?? null
    let month: string | null = null
    if (firstInPlan !== null && firstInPlan.date.getMonth() !== lastMonth) {
      month = monthLabel(firstInPlan.date)
      lastMonth = firstInPlan.date.getMonth()
    }
    return { key: gridStart.getTime() + w, cells, month }
  })
}

function dayPace(plan: PlanDay, paces: number[]): number {
  return Math.max(0, ...plan.runIndexes.map((i) => paces.at(i) ?? 0))
}

function DayDetail({ plan }: { plan: PlanDay }): React.ReactElement {
  const date = plan.date.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })
  const puzzles = Math.max(1, Math.round(plan.puzzles))
  const starting = plan.runStart ? plan.runIndexes.at(-1) : undefined
  return (
    <div className="flex flex-col gap-0.5">
      {starting !== undefined && (
        <span className="-mx-3 mb-1 flex items-center gap-1.5 border-b px-3 pb-1.5 font-medium">
          <RunIcon className="h-3 w-3 fill-current" />
          {`${runName(starting)} starts`}
        </span>
      )}
      <span className="font-medium">{date}</span>
      <span className="text-muted-foreground">
        {plan.runIndexes.length === 0
          ? 'Rest day'
          : `${plan.runIndexes.map(runName).join(' and ')} · ${String(puzzles)} ${puzzles === 1 ? 'puzzle' : 'puzzles'}`}
      </span>
    </div>
  )
}

interface DayCellProps {
  cell: Cell
  paces: number[]
  open: boolean
  onOpenChange: (open: boolean) => void
}

function DayCell({ cell, paces, open, onOpenChange }: DayCellProps): React.ReactElement {
  const { date, plan } = cell
  if (plan === null) {
    return <span className="flex h-8 w-full items-center justify-center text-xs text-muted-foreground/30 tabular-nums">{date.getDate()}</span>
  }
  const pace = dayPace(plan, paces)
  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={plan.date.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}
          onPointerEnter={(e) => { if (e.pointerType === 'mouse') onOpenChange(true) }}
          onPointerLeave={(e) => { if (e.pointerType === 'mouse') onOpenChange(false) }}
          onClick={(e) => { if (open) e.preventDefault() }}
          className={cn(
            'relative flex h-8 w-full items-center justify-center rounded-md text-xs tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-ring',
            pace === 0 ? REST_CLASS : PACE_CLASSES[paceShade(pace, paces, PACE_CLASSES.length)],
            plan.runStart && 'font-semibold',
          )}
        >
          {date.getDate()}
          {plan.runStart && <RunIcon className="absolute right-0.5 top-0.5 h-2.5 w-2.5 fill-current" />}
        </button>
      </PopoverTrigger>
      <PopoverContent side="top" align="center" className="w-auto px-3 py-1.5 text-xs" onOpenAutoFocus={(e) => { e.preventDefault() }}>
        <DayDetail plan={plan} />
      </PopoverContent>
    </Popover>
  )
}

export function ScheduleCalendar({ runs, puzzleCount, start }: { runs: ScheduleRunDef[]; puzzleCount: number; start: Date }): React.ReactElement | null {
  const days = useMemo(() => schedulePlan(runs, puzzleCount, start), [runs, puzzleCount, start])
  const [openDay, setOpenDay] = useState<number | null>(null)
  const weeks = useMemo(() => weeksOf(days), [days])
  if (weeks.length === 0) return null
  const paces = runPaces(runs, puzzleCount)
  const usedShades = [...new Set(paces.filter((p) => p > 0).map((p) => paceShade(p, paces, PACE_CLASSES.length)))].sort((a, b) => a - b)

  return (
    <div className="flex flex-col gap-4 rounded-lg border bg-card p-4">
      <div className="flex flex-col gap-0.5">
        <span className="font-medium">Day by day</span>
        <p className="text-xs text-muted-foreground">Puzzles a day to finish each run on time, if you start today.</p>
      </div>
      <div className="flex gap-1">
        <div className="flex shrink-0 flex-col gap-1 pr-1">
          <span className="h-5" />
          {WEEKDAYS.map((d) => <span key={d} className="flex h-8 items-center text-xs text-muted-foreground">{d}</span>)}
        </div>
        <SideScroll className="flex-1">
          <div className="flex w-full min-w-max gap-1 pb-1">
            {weeks.map((week, weekIndex) => (
              <div key={week.key} {...(weekIndex === 0 ? ROWS_ATTR : {})} className="flex min-w-8 flex-1 flex-col gap-1">
                <span className="h-5 w-8 overflow-visible whitespace-nowrap text-xs text-muted-foreground">{week.month}</span>
                {week.cells.map((cell) => (
                  <DayCell
                    key={cell.date.getTime()}
                    cell={cell}
                    paces={paces}
                    open={openDay === cell.date.getTime()}
                    onOpenChange={(open) => { setOpenDay(open ? cell.date.getTime() : null) }}
                  />
                ))}
              </div>
            ))}
          </div>
        </SideScroll>
      </div>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5">
          Fewer puzzles
          {usedShades.map((i) => <span key={i} className={cn('h-3.5 w-3.5 rounded-sm', PACE_CLASSES[i])} />)}
          More puzzles
        </span>
        <span className="flex items-center gap-1.5"><span className={cn('h-3.5 w-3.5 rounded-sm', REST_CLASS)} />Rest day</span>
        <span className="flex items-center gap-1.5"><RunIcon className="h-3 w-3 fill-current text-foreground" />A run starts</span>
      </div>
    </div>
  )
}
