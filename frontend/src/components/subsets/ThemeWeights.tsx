import type * as React from 'react'
import { useState, useEffect } from 'react'
import { api, type Theme } from '../../lib/api'
import { Input } from '../ui/input'
import { cn } from '../../lib/utils'
import { ThemeSlider } from './ThemeSlider'
import { ignoreHandledError } from '../../lib/noop'
import { formatDecimal } from '../../lib/format'

export const THEME_WEIGHT_EXCLUDED = 0
export const THEME_WEIGHT_REQUIRED = 4

export function isExcludedWeight(weight: number): boolean {
  return weight <= THEME_WEIGHT_EXCLUDED
}

export function isRequiredWeight(weight: number): boolean {
  return weight >= THEME_WEIGHT_REQUIRED
}

export function summarizeThemeWeights(weights: Record<string, number>): string {
  const values = Object.values(weights)
  if (values.length === 0) return 'All equal'
  const required = values.filter(isRequiredWeight).length
  const excluded = values.filter(isExcludedWeight).length
  const adjusted = values.length - required - excluded
  const parts = [
    required > 0 ? `${required} required` : null,
    excluded > 0 ? `${excluded} excluded` : null,
    adjusted > 0 ? `${adjusted} adjusted` : null,
  ].filter((p): p is string => p !== null)
  return parts.join(' · ')
}

function weightLabel(weight: number): string {
  if (isExcludedWeight(weight)) return 'Excluded'
  if (isRequiredWeight(weight)) return 'Required'
  return formatDecimal(weight)
}

interface ThemeWeightsProps {
  value: Record<string, number>
  onChange: (v: Record<string, number>) => void
  disabled?: boolean
}


function ThemeRow({
  theme,
  weight,
  onChange,
  disabled,
}: {
  theme: Theme
  weight: number
  onChange: (v: number) => void
  disabled: boolean
}): React.ReactElement {
  return (
    <div
      className={cn(
        'flex items-center gap-4 rounded-md bg-muted/50 px-3 py-2.5 sm:gap-8',
        isRequiredWeight(weight) && 'bg-primary/10 ring-1 ring-primary/40',
        isExcludedWeight(weight) && 'opacity-60',
      )}
    >
      <div className="group relative min-w-0 flex-1 cursor-default">
        <p className="text-sm">{theme.displayName ?? theme.name}</p>
        {theme.description && (
          <div className="pointer-events-none absolute left-0 top-5 z-10 w-64 rounded border bg-background p-2 text-xs text-muted-foreground shadow opacity-0 transition-opacity duration-150 group-hover:opacity-100">
            {theme.description}
          </div>
        )}
      </div>
      <div className="flex w-1/2 shrink-0 flex-col gap-0.5 sm:w-[45%]">
        <div className="flex items-center gap-2">
          <div className="flex-1">
            <ThemeSlider
              value={weight}
              onChange={onChange}
              disabled={disabled}
              ariaLabel={`Weight for ${theme.displayName ?? theme.name}`}
            />
          </div>
          <span
            className={cn(
              'w-16 shrink-0 text-right text-xs tabular-nums text-muted-foreground',
              isRequiredWeight(weight) && 'font-medium text-primary',
            )}
          >
            {weightLabel(weight)}
          </span>
        </div>
        <div className="mr-[4.5rem] flex justify-between text-[10px] uppercase tracking-wide text-muted-foreground/70">
          <span>Excluded</span>
          <span>Required</span>
        </div>
      </div>
    </div>
  )
}

export function ThemeWeights({ value, onChange, disabled = false }: ThemeWeightsProps): React.ReactElement {
  const [themes, setThemes] = useState<Theme[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')

  useEffect(() => {
    api.themes
      .list()
      .then(setThemes)
      .catch(ignoreHandledError)
      .finally(() => { setLoading(false); })
  }, [])

  const handleWeightChange = (name: string, weight: number): void => {
    const rest = Object.fromEntries(Object.entries(value).filter(([key]) => key !== name))
    onChange(Math.abs(weight - 1) < 0.001 ? rest : { ...rest, [name]: weight })
  }

  const getWeight = (name: string): number => value[name] ?? 1

  const filtered = themes.filter((t) => {
    if (!search) return true
    const q = search.toLowerCase()
    return (
      t.name.toLowerCase().includes(q) ||
      (t.displayName ?? '').toLowerCase().includes(q)
    )
  })

  if (loading) {
    return <p className="py-4 text-center text-sm text-muted-foreground">Loading themes…</p>
  }

  return (
    <div className="flex flex-col gap-2">
      <Input
        placeholder="Search themes…"
        value={search}
        onChange={(e) => { setSearch(e.target.value); }}
        disabled={disabled}
        className="h-9"
      />
      <p className="text-xs text-muted-foreground">
        Drag a theme fully left to exclude it, fully right to require it. Puzzles must have at least one Required theme; puzzles with an Excluded theme are never picked.
      </p>
      <div className="flex flex-col gap-1.5">
        {filtered.map((t) => (
          <ThemeRow
            key={t.name}
            theme={t}
            weight={getWeight(t.name)}
            onChange={(v) => { handleWeightChange(t.name, v); }}
            disabled={disabled}
          />
        ))}
      </div>
    </div>
  )
}
