import type * as React from 'react'
import { Plus, Trash2, X } from 'lucide-react'
import type { ScheduleRunDef } from '../../lib/api'
import { runName } from '../../lib/progressCopy'
import { cn, formatNumber } from '../../lib/utils'
import { Button } from '../ui/button'
import { DurationInput, formatDuration } from './DurationInput'

const HOURS_PER_DAY = 24
const DEFAULT_RUN_HOURS = 168
const DEFAULT_BREAK_HOURS = 24

export interface RunsEditorProps {
  runs: ScheduleRunDef[]
  onChange: (runs: ScheduleRunDef[]) => void
  puzzleCount: number
  maxRuns: number
  editable: boolean
  disabled: boolean
}

interface RowProps {
  run: ScheduleRunDef
  index: number
  p: RunsEditorProps
}

function perDay(puzzleCount: number, hours: number): string {
  return `≈ ${formatNumber(Math.ceil(puzzleCount / Math.max(1, hours / HOURS_PER_DAY)))} puzzles a day`
}

function setRun(p: RunsEditorProps, index: number, patch: Partial<ScheduleRunDef>): void {
  p.onChange(p.runs.map((r, i) => (i === index ? { ...r, ...patch } : r)))
}

function removeRun(p: RunsEditorProps, index: number): void {
  const rest = p.runs.filter((_, i) => i !== index)
  p.onChange(rest.map((r, i) => (i === rest.length - 1 ? { ...r, break_after_hours: 0 } : r)))
}

function addRun(p: RunsEditorProps): void {
  p.onChange([...p.runs, { target_hours: DEFAULT_RUN_HOURS, break_after_hours: 0 }])
}

function canAdd(p: RunsEditorProps): boolean {
  return p.editable && p.runs.length < p.maxRuns
}

function IconButton({ label, onClick, disabled, children, className }: { label: string; onClick: () => void; disabled: boolean; children: React.ReactNode; className?: string }): React.ReactElement {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      className={cn('flex h-7 w-7 shrink-0 items-center justify-center rounded text-muted-foreground hover:bg-accent hover:text-foreground disabled:opacity-40', className)}
    >
      {children}
    </button>
  )
}

function AddButton({ onClick, disabled, children }: { onClick: () => void; disabled: boolean; children: React.ReactNode }): React.ReactElement {
  return (
    <Button variant="outline" size="sm" onClick={onClick} disabled={disabled} className="h-8 gap-1.5 text-sm">
      <Plus className="h-3.5 w-3.5" />
      {children}
    </Button>
  )
}

function Hint({ p, hours }: { p: RunsEditorProps; hours: number }): React.ReactElement | null {
  if (p.puzzleCount === 0) return null
  return <span className="text-xs text-muted-foreground tabular-nums">{perDay(p.puzzleCount, hours)}</span>
}

function ListRun({ run, index, p }: RowProps): React.ReactElement {
  return (
    <>
      <li className={cn('flex items-center gap-3 px-4 py-2', index > 0 && 'border-t')}>
        <span className="w-20 shrink-0 text-sm font-medium">{runName(index)}</span>
        {p.editable
          ? <DurationInput label={`${runName(index)} length`} value={run.target_hours} onChange={(h) => { setRun(p, index, { target_hours: h }) }} disabled={p.disabled} />
          : <span className="text-sm">{formatDuration(run.target_hours)}</span>}
        <Hint p={p} hours={run.target_hours} />
        {p.editable && p.runs.length > 1 && (
          <IconButton label={`Remove ${runName(index)}`} disabled={p.disabled} onClick={() => { removeRun(p, index) }} className="ml-auto"><Trash2 className="h-3.5 w-3.5" /></IconButton>
        )}
      </li>
      {index < p.runs.length - 1 && <ListBreak run={run} index={index} p={p} />}
    </>
  )
}

function ListBreak({ run, index, p }: RowProps): React.ReactElement | null {
  if (run.break_after_hours === 0) {
    if (!p.editable) return null
    return (
      <li className="flex items-center gap-3 border-t bg-muted/30 px-4 py-2">
        <AddButton disabled={p.disabled} onClick={() => { setRun(p, index, { break_after_hours: DEFAULT_BREAK_HOURS }) }}>Add break</AddButton>
      </li>
    )
  }
  return (
    <li className="flex items-center gap-3 border-t bg-muted/30 px-4 py-2">
      <span className="w-20 shrink-0 text-sm text-muted-foreground">Break</span>
      {p.editable
        ? <DurationInput label={`Break after ${runName(index)}`} value={run.break_after_hours} onChange={(h) => { setRun(p, index, { break_after_hours: h }) }} disabled={p.disabled} />
        : <span className="text-xs text-muted-foreground">{formatDuration(run.break_after_hours)}</span>}
      {p.editable && (
        <IconButton label={`Remove break after ${runName(index)}`} disabled={p.disabled} onClick={() => { setRun(p, index, { break_after_hours: 0 }) }} className="ml-auto"><X className="h-3.5 w-3.5" /></IconButton>
      )}
    </li>
  )
}

export function RunsEditor(p: RunsEditorProps): React.ReactElement {
  return (
    <ul className="overflow-hidden rounded-md border">
      {p.runs.map((run, i) => (
        // eslint-disable-next-line @eslint-react/no-array-index-key -- runs have no identity beyond their position in the schedule
        <ListRun key={i} run={run} index={i} p={p} />
      ))}
      {canAdd(p) && (
        <li className={cn('px-4 py-2', p.runs.length > 0 && 'border-t')}><AddButton disabled={p.disabled} onClick={() => { addRun(p) }}>Add run</AddButton></li>
      )}
    </ul>
  )
}
