import type * as React from 'react'
import { useState } from 'react'
import type { RunTarget } from '../../lib/api'
import { Lock } from 'lucide-react'
import { cn } from '../../lib/utils'
import { solveTimeRange } from '../../lib/solveTimeRange'
import { Slider } from '../ui/slider'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../ui/table'
import { ConfigSection } from '../entity/EntityPage'
import { runName } from '../../lib/progressCopy'
import { formatClock, formatPercent } from '../../lib/format'
import { StatusBadge, type StatusValue } from '../StatusBadge'

export interface Goal {
  accuracy: number | null
  minSeconds: number | null
  maxSeconds: number | null
}

const NO_GOAL: Goal = { accuracy: null, minSeconds: null, maxSeconds: null }

export function goalFromTarget(t: RunTarget | undefined): Goal {
  if (t === undefined) return NO_GOAL
  return { accuracy: t.targetAccuracy, minSeconds: t.targetMinSolveSeconds, maxSeconds: t.targetMaxSolveSeconds }
}

export function formatAccuracy(g: Goal): string {
  return g.accuracy !== null ? formatPercent(g.accuracy) : '—'
}

export function formatSolveWindow(g: Goal): string {
  if (g.maxSeconds === null || g.maxSeconds === 0) return '—'
  if (g.minSeconds === null || g.minSeconds === 0) return `≤ ${formatClock(g.maxSeconds)}`
  return `${formatClock(g.minSeconds)} – ${formatClock(g.maxSeconds)}`
}

export function GoalFields({
  value,
  onChange,
  onCommit,
  disabled,
}: {
  value: Goal
  onChange: (g: Goal) => void
  onCommit?: (g: Goal) => void
  disabled: boolean
}): React.ReactElement {
  return (
    <div className="flex flex-col gap-8">
      <AccuracyField value={value} onChange={onChange} onCommit={onCommit} disabled={disabled} />

      <SolveTimeField value={value} onChange={onChange} onCommit={onCommit} disabled={disabled} />
    </div>
  )
}

const STEP = 5
const MAX_SECONDS = 600

interface FieldProps {
  value: Goal
  onChange: (g: Goal) => void
  onCommit?: (g: Goal) => void
  disabled: boolean
}

function windowFrom(value: Goal, values: (number | undefined)[]): Goal {
  const { min, max } = solveTimeRange(values)
  return { ...value, minSeconds: min, maxSeconds: max }
}

function Segmented<T extends string>({
  options,
  value,
  onSelect,
  disabled,
}: {
  options: { key: T; label: string }[]
  value: T
  onSelect: (key: T) => void
  disabled: boolean
}): React.ReactElement {
  return (
    <div role="radiogroup" className="mb-1 inline-flex self-start rounded-md border p-0.5">
      {options.map((o) => (
        <button
          key={o.key}
          type="button"
          role="radio"
          aria-checked={o.key === value}
          disabled={disabled}
          onClick={() => { onSelect(o.key) }}
          className={cn(
            'rounded px-3 py-1 text-xs transition-colors disabled:opacity-50',
            o.key === value ? 'bg-muted font-medium text-foreground' : 'text-muted-foreground hover:text-foreground',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

type SolveMode = 'none' | 'limit' | 'window'

function modeOf(g: Goal): SolveMode {
  if (g.maxSeconds === null) return 'none'
  return g.minSeconds === null ? 'limit' : 'window'
}

const DEFAULT_ACCURACY = 80

function AccuracyField({ value, onChange, onCommit, disabled }: FieldProps): React.ReactElement {
  const set = (accuracy: number | null): void => {
    const next = { ...value, accuracy }
    onChange(next)
    onCommit?.(next)
  }
  const at = (v: number | undefined): Goal => ({ ...value, accuracy: v ?? 0 })
  return (
    <ConfigSection
      title="Accuracy"
      description="The share of this run's puzzles you solve the first time you see them, without a wrong move. A puzzle you fail and solve later does not count. The accuracy chart shows your goal as a line to aim for."
    >
      <Segmented
        options={[
          { key: 'none', label: 'No goal' },
          { key: 'target', label: 'Target' },
        ]}
        value={value.accuracy === null ? 'none' : 'target'}
        onSelect={(k) => { set(k === 'none' ? null : (value.accuracy ?? DEFAULT_ACCURACY)) }}
        disabled={disabled}
      />
      {value.accuracy !== null && (
        <>
          <Slider
            min={0}
            max={100}
            step={1}
            value={[value.accuracy]}
            onValueChange={([v]) => { onChange(at(v)) }}
            onValueCommit={([v]) => { onCommit?.(at(v)) }}
            disabled={disabled}
          />
          <div className="flex justify-between text-xs text-muted-foreground">
            <span>0%</span>
            <span>At least <span className="font-medium text-foreground tabular-nums">{formatPercent(value.accuracy)}</span></span>
            <span>100%</span>
          </div>
        </>
      )}
    </ConfigSection>
  )
}

function SolveTimeField({ value, onChange, onCommit, disabled }: FieldProps): React.ReactElement {
  const mode = modeOf(value)
  const setMode = (m: SolveMode): void => {
    const max = value.maxSeconds ?? 120
    let next: Goal = { ...value, minSeconds: null, maxSeconds: null }
    if (m === 'limit') next = { ...value, minSeconds: null, maxSeconds: max }
    if (m === 'window') next = { ...value, maxSeconds: max, minSeconds: value.minSeconds ?? Math.max(STEP, Math.round(max / 3 / STEP) * STEP) }
    onChange(next)
    onCommit?.(next)
  }
  const single = (v: number | undefined): Goal => ({ ...value, minSeconds: null, maxSeconds: Math.max(STEP, v ?? STEP) })
  return (
    <ConfigSection
      title="Solve time"
      description="While you solve, the timer gives a helpful indication of whether you are staying below your limit or within your intended window. It never stops a puzzle or counts it as failed."
    >
      <Segmented
        options={[
          { key: 'none', label: 'No goal' },
          { key: 'limit', label: 'Time limit' },
          { key: 'window', label: 'Time window' },
        ]}
        value={mode}
        onSelect={setMode}
        disabled={disabled}
      />
      {mode === 'limit' && (
        <>
          <Slider
            min={0}
            max={MAX_SECONDS}
            step={STEP}
            value={[value.maxSeconds ?? 120]}
            onValueChange={([v]) => { onChange(single(v)) }}
            onValueCommit={([v]) => { onCommit?.(single(v)) }}
            disabled={disabled}
          />
          <div className="flex justify-between text-xs text-muted-foreground">
            <span>0:00</span>
            <span>At most <span className="font-medium text-foreground tabular-nums">{formatClock(value.maxSeconds ?? 120)}</span></span>
            <span>10:00</span>
          </div>
        </>
      )}
      {mode === 'window' && (
        <>
          <Slider
            min={0}
            max={MAX_SECONDS}
            step={STEP}
            minStepsBetweenThumbs={1}
            value={[value.minSeconds ?? 0, value.maxSeconds ?? 0]}
            onValueChange={(v) => { onChange(windowFrom(value, v)) }}
            onValueCommit={(v) => { onCommit?.(windowFrom(value, v)) }}
            disabled={disabled}
          />
          <div className="flex justify-between text-xs">
            <span className="text-muted-foreground">At least <span className="font-medium text-foreground tabular-nums">{formatClock(value.minSeconds ?? 0)}</span></span>
            <span className="text-muted-foreground">At most <span className="font-medium text-foreground tabular-nums">{formatClock(value.maxSeconds ?? 0)}</span></span>
          </div>
        </>
      )}
    </ConfigSection>
  )
}

function isOver(status: StatusValue | undefined): boolean {
  return status !== undefined && status !== 'not_started' && status !== 'in_progress'
}

export function GoalPlan({
  statuses,
  plan,
  onChange,
  onCommit,
  editable,
}: {
  statuses: StatusValue[]
  plan: Goal[]
  onChange: (runIndex: number, goal: Goal) => void
  onCommit: (runIndex: number, goal: Goal) => void
  editable: boolean
}): React.ReactElement {
  const firstOpen = statuses.findIndex((s) => !isOver(s))
  const [selected, setSelected] = useState<number>(firstOpen === -1 ? 0 : firstOpen)
  const canEdit = (i: number): boolean => editable && !isOver(statuses.at(i))
  const current = plan.at(selected) ?? NO_GOAL

  return (
    <div className="flex flex-col gap-8">
      <div className="overflow-x-auto rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Run</TableHead>
              <TableHead>Accuracy</TableHead>
              <TableHead>Solve time</TableHead>
              <TableHead className="text-right">Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {plan.map((g, i) => {
              const open = canEdit(i)
              return (
                <TableRow
                  // eslint-disable-next-line @eslint-react/no-array-index-key -- a run is identified by its position in the schedule
                  key={i}
                  onClick={() => { if (open) setSelected(i) }}
                  className={cn(open ? 'cursor-pointer' : 'text-muted-foreground', i === selected && 'bg-muted/60 hover:bg-muted/60')}
                >
                  <TableCell className="whitespace-nowrap text-sm">{runName(i)}</TableCell>
                  <TableCell className="whitespace-nowrap text-sm tabular-nums">{formatAccuracy(g)}</TableCell>
                  <TableCell className="whitespace-nowrap text-sm tabular-nums">{formatSolveWindow(g)}</TableCell>
                  <TableCell className="whitespace-nowrap text-right">
                    <span className="inline-flex items-center gap-1.5">
                      {!open && <Lock className="h-3 w-3 text-muted-foreground" />}
                      <StatusBadge status={statuses.at(i) ?? 'not_started'} />
                    </span>
                  </TableCell>
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      </div>

      {canEdit(selected) && (
        <section className="flex flex-col gap-5">
          <h3 className="text-sm font-semibold">{runName(selected)} goals</h3>
          <GoalFields value={current} onChange={(g) => { onChange(selected, g) }}
            onCommit={(g) => { onCommit(selected, g) }} disabled={false} />
        </section>
      )}
    </div>
  )
}
