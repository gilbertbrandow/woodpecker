import type * as React from 'react'
import { useState, useEffect, useRef } from 'react'
import { Input } from '../ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../ui/select'

type Unit = 'hours' | 'days' | 'weeks' | 'months'

interface DurationInputProps {
  value: number
  onChange: (hours: number) => void
  disabled?: boolean
  allowZero?: boolean
  label?: string
}

const MULTIPLIERS: Record<Unit, number> = {
  hours: 1,
  days: 24,
  weeks: 168,
  months: 720,
}

function smartUnit(hours: number): Unit {
  if (hours === 0) return 'hours'
  if (hours >= 720 && hours % 720 === 0) return 'months'
  if (hours >= 168 && hours % 168 === 0) return 'weeks'
  if (hours >= 24 && hours % 24 === 0) return 'days'
  return 'hours'
}

export function formatDuration(hours: number): string {
  if (hours === 0) return 'no break'
  if (hours % 720 === 0) return `${hours / 720} month${hours / 720 !== 1 ? 's' : ''}`
  if (hours % 168 === 0) return `${hours / 168} week${hours / 168 !== 1 ? 's' : ''}`
  if (hours % 24 === 0) return `${hours / 24} day${hours / 24 !== 1 ? 's' : ''}`
  return `${hours} hour${hours !== 1 ? 's' : ''}`
}

function displayFor(value: number, unit: Unit, minValue: number): string {
  if (value === 0) return String(minValue)
  return String(value / MULTIPLIERS[unit])
}

export function DurationInput({ value, onChange, disabled, allowZero, label }: DurationInputProps): React.ReactElement {
  const minValue = allowZero ? 0 : 1
  const [unit, setUnit] = useState<Unit>(() => smartUnit(value))
  const [displayValue, setDisplayValue] = useState<string>(() => displayFor(value, smartUnit(value), minValue))
  const lastEmittedRef = useRef<number>(value)

  useEffect(() => {
    if (value !== lastEmittedRef.current) {
      lastEmittedRef.current = value
      const newUnit = smartUnit(value)
      setUnit(newUnit)
      setDisplayValue(displayFor(value, newUnit, minValue))
    }
  }, [value, minValue])

  const handleUnitChange = (newUnit: Unit): void => {
    const parsed = parseInt(displayValue, 10)
    const displayNum = isNaN(parsed) ? minValue : parsed
    setUnit(newUnit)
    lastEmittedRef.current = displayNum * MULTIPLIERS[newUnit]
    onChange(displayNum * MULTIPLIERS[newUnit])
  }

  const handleNumberChange = (e: React.ChangeEvent<HTMLInputElement>): void => {
    const raw = e.target.value
    setDisplayValue(raw)
    const parsed = parseInt(raw, 10)
    if (!isNaN(parsed) && parsed >= minValue) {
      lastEmittedRef.current = parsed * MULTIPLIERS[unit]
      onChange(parsed * MULTIPLIERS[unit])
    }
  }

  const handleBlur = (): void => {
    const parsed = parseInt(displayValue, 10)
    const valid = isNaN(parsed) ? minValue : Math.max(minValue, parsed)
    setDisplayValue(String(valid))
    lastEmittedRef.current = valid * MULTIPLIERS[unit]
    onChange(valid * MULTIPLIERS[unit])
  }

  return (
    <div className="flex items-center gap-1.5">
      <Input
        type="number"
        min={minValue}
        value={displayValue}
        onChange={handleNumberChange}
        onBlur={handleBlur}
        disabled={disabled}
        aria-label={label}
        className="h-8 w-16 text-sm tabular-nums"
      />
      <Select value={unit} onValueChange={(val) => { handleUnitChange(val as Unit); }} disabled={disabled}>
        <SelectTrigger size="sm" className="w-28" aria-label={label === undefined ? undefined : `${label} unit`}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="hours">hours</SelectItem>
          <SelectItem value="days">days</SelectItem>
          <SelectItem value="weeks">weeks</SelectItem>
          <SelectItem value="months">months</SelectItem>
        </SelectContent>
      </Select>
    </div>
  )
}
