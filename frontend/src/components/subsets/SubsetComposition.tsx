import type * as React from 'react'
import type { PuzzleTypeShare, RatingRange, TrainingItemSource } from '../../lib/api'
import { cn } from '../../lib/utils'
import { Tooltip, TooltipContent, TooltipTrigger } from '../ui/tooltip'
import { formatPercent } from '../../lib/format'

interface PuzzleTypeStyle {
  label: string
  fillClass: string
  swatchClass: string
}

const PUZZLE_TYPE_STYLES: Record<TrainingItemSource, PuzzleTypeStyle> = {
  LICHESS_TACTIC: { label: 'Tactical', fillClass: 'fill-cyan-500', swatchClass: 'bg-cyan-500' },
  SCRAPED_POSITIONAL: { label: 'Positional', fillClass: 'fill-indigo-500', swatchClass: 'bg-indigo-500' },
  DECOY: { label: 'Decoy', fillClass: 'fill-amber-500', swatchClass: 'bg-amber-500' },
}

export function formatRatingRange(range: RatingRange | null | undefined): string | null {
  if (range === null || range === undefined) return null
  return range.min === range.max ? String(range.min) : `${range.min}–${range.max}`
}

export function describePuzzleTypeMix(mix: PuzzleTypeShare[]): string {
  return mix.map((share) => `${PUZZLE_TYPE_STYLES[share.source].label} ${formatPercent(share.percent, 0)}`).join(', ')
}

interface PuzzleTypeBarProps {
  mix: PuzzleTypeShare[]
  className?: string
}

export function PuzzleTypeBar({ mix, className }: PuzzleTypeBarProps): React.ReactElement {
  const offsets = mix.map((_, i) => mix.slice(0, i).reduce((sum, share) => sum + share.percent, 0))
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span
          className={cn('flex w-full max-w-40 items-center py-1', className)}
          aria-label={`Puzzle types: ${describePuzzleTypeMix(mix)}`}
        >
          <svg className="h-1.5 w-full overflow-hidden rounded-full bg-muted" aria-hidden="true">
            {mix.map((share, i) => {
              const x = offsets[i]
              return (
                <rect
                  key={share.source}
                  x={`${x}%`}
                  width={`${share.percent}%`}
                  height="100%"
                  className={PUZZLE_TYPE_STYLES[share.source].fillClass}
                />
              )
            })}
          </svg>
        </span>
      </TooltipTrigger>
      <TooltipContent side="bottom" align="start">
        <p className="mb-1 font-medium">Puzzle types</p>
        <ul className="flex flex-col gap-0.5">
          {mix.map((share) => (
            <li key={share.source} className="flex items-center gap-2">
              <span className={cn('h-2 w-2 shrink-0 rounded-full', PUZZLE_TYPE_STYLES[share.source].swatchClass)} />
              <span className="flex-1">{PUZZLE_TYPE_STYLES[share.source].label}</span>
              <span className="tabular-nums text-muted-foreground">{formatPercent(share.percent, 0)}</span>
            </li>
          ))}
        </ul>
      </TooltipContent>
    </Tooltip>
  )
}

interface RatingRangeTextProps {
  range: RatingRange | null | undefined
  showLabel?: boolean
  className?: string
}

export function RatingRangeText({ range, showLabel = true, className }: RatingRangeTextProps): React.ReactElement | null {
  const text = formatRatingRange(range)
  if (text === null) return null
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span className={cn('shrink-0 tabular-nums', className)}>
          {showLabel && <span className="text-muted-foreground/70">Rating </span>}
          {text}
        </span>
      </TooltipTrigger>
      <TooltipContent side="bottom" align="start" className="max-w-56">
        Lowest to highest Lichess puzzle rating among the tactical puzzles in this subset.
      </TooltipContent>
    </Tooltip>
  )
}
