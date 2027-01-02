import type * as React from 'react'
import type { PuzzleOrder } from '../../lib/api'
import { cn } from '../../lib/utils'
import { RadioGroup, RadioGroupItem } from '../ui/radio-group'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select'

const MAX_REPEATS = 5

type FailedMode = 'none' | 'queue'

interface Option<T extends string> {
  value: T
  label: string
  description: string
}

const ORDER_OPTIONS: Option<PuzzleOrder>[] = [
  { value: 'random', label: 'Random', description: 'Shuffled independently at the start of each run.' },
  { value: 'fixed', label: 'Fixed', description: "Follows the subset's curation order. Identical across runs." },
  { value: 'rating_asc', label: 'Rating ↑', description: 'Easiest first. Identical across runs.' },
  { value: 'rating_desc', label: 'Rating ↓', description: 'Hardest first. Identical across runs.' },
]

const FAILED_OPTIONS: Option<FailedMode>[] = [
  { value: 'none', label: 'No repetition', description: 'Failure is recorded. Puzzle is not repeated in this run.' },
  { value: 'queue', label: 'Re-queue', description: 'Failed puzzle is appended to the end of the remaining queue.' },
]

interface ChoiceProps<T extends string> {
  name: string
  options: Option<T>[]
  value: T
  onChange: (value: T) => void
  disabled: boolean
  extra?: React.ReactNode
}

function Cards<T extends string>({ name, options, value, onChange, disabled, extra }: ChoiceProps<T>): React.ReactElement {
  return (
    <div className="flex flex-col gap-3">
      <RadioGroup value={value} onValueChange={(v) => { onChange(v as T) }} disabled={disabled} className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {options.map((o) => (
          <label
            key={o.value}
            htmlFor={`${name}-card-${o.value}`}
            className={cn(
              'flex items-start gap-3 rounded-md border p-3 transition-colors',
              disabled ? 'cursor-not-allowed' : 'cursor-pointer',
              o.value === value && (disabled ? 'border-foreground/40 bg-muted/40' : 'border-foreground bg-muted/40'),
              o.value !== value && (disabled ? 'border-dashed opacity-50' : 'hover:bg-muted/30'),
            )}
          >
            <RadioGroupItem value={o.value} id={`${name}-card-${o.value}`} className="mt-0.5" />
            <span className="flex flex-col gap-0.5">
              <span className="text-sm font-medium">{o.label}</span>
              <span className="text-xs text-muted-foreground">{o.description}</span>
            </span>
          </label>
        ))}
      </RadioGroup>
      {extra}
    </div>
  )
}

function RepeatsField({ value, onChange, disabled }: { value: number; onChange: (n: number) => void; disabled: boolean }): React.ReactElement {
  return (
    <div className="flex items-center gap-2 text-sm text-muted-foreground">
      <span>Repeat up to</span>
      <Select value={String(value)} onValueChange={(v) => { onChange(Number(v)) }} disabled={disabled}>
        <SelectTrigger size="sm" aria-label="Maximum repeats" className="w-16">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {Array.from({ length: MAX_REPEATS }, (_, i) => i + 1).map((n) => <SelectItem key={n} value={String(n)}>{n}</SelectItem>)}
        </SelectContent>
      </Select>
      <span>{value === 1 ? 'time' : 'times'}</span>
    </div>
  )
}

export function PuzzleOrderField({ value, onChange, disabled }: { value: PuzzleOrder; onChange: (v: PuzzleOrder) => void; disabled: boolean }): React.ReactElement {
  return <Cards name="Puzzle order" options={ORDER_OPTIONS} value={value} onChange={onChange} disabled={disabled} />
}

export function FailedPuzzlesField({ mode, repeats, onModeChange, onRepeatsChange, disabled }: {
  mode: FailedMode
  repeats: number
  onModeChange: (m: FailedMode) => void
  onRepeatsChange: (n: number) => void
  disabled: boolean
}): React.ReactElement {
  const extra = mode === 'queue' ? <RepeatsField value={repeats} onChange={onRepeatsChange} disabled={disabled} /> : undefined
  return <Cards name="Failed puzzles" options={FAILED_OPTIONS} value={mode} onChange={onModeChange} disabled={disabled} extra={extra} />
}
