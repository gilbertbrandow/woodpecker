import type * as React from 'react'
import { BadgeCheck, Check } from 'lucide-react'
import type { PuzzleTypeShare, RatingRange, Subset } from '../../lib/api'
import { cn } from '../../lib/utils'
import { StatusIcon } from '../StatusBadge'
import { TruncatedText } from '../TruncatedText'
import { UserAvatar } from '../UserAvatar'
import { Tooltip, TooltipContent, TooltipTrigger } from '../ui/tooltip'
import { PuzzleTypeBar, RatingRangeText, formatRatingRange } from './SubsetComposition'

export type SubsetPickerOption = Pick<Subset, 'id' | 'name' | 'status' | 'ownedBy' | 'createdAt' | 'lockedAt'> & {
  hasTrained?: boolean
  puzzleTypeMix?: PuzzleTypeShare[]
  ratingRange?: RatingRange | null
}

export function formatSubsetDate(subset: Pick<Subset, 'createdAt' | 'lockedAt'>): string {
  const date = new Date(subset.lockedAt ?? subset.createdAt).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
  return `${subset.lockedAt ? 'Locked' : 'Created'} ${date}`
}

export function TrainedIcon({ className }: { className?: string }): React.ReactElement {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span
          role="img"
          aria-label="Trained by me"
          className={cn('inline-flex shrink-0 items-center text-green-700 dark:text-green-400', className)}
        >
          <BadgeCheck className="h-3.5 w-3.5" />
        </span>
      </TooltipTrigger>
      <TooltipContent side="top">Trained by me</TooltipContent>
    </Tooltip>
  )
}

interface SubsetPickerItemProps {
  subset: SubsetPickerOption
  selected?: boolean
  className?: string
}

export function SubsetPickerItem({ subset, selected = false, className }: SubsetPickerItemProps): React.ReactElement {
  const mix = subset.puzzleTypeMix ?? []
  const hasRating = formatRatingRange(subset.ratingRange) !== null

  return (
    <div className={cn('flex w-full min-w-0 items-start gap-2.5', className)}>
      <UserAvatar user={subset.ownedBy} className="mt-0.5 h-6 w-6" />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <div className="flex min-w-0 items-center gap-1.5">
          <TruncatedText text={subset.name} className="font-medium" />
          <StatusIcon status={subset.status} />
          {subset.hasTrained && <TrainedIcon />}
          {selected && <Check className="ml-auto h-3.5 w-3.5 shrink-0 pl-0.5 text-foreground/60" />}
        </div>
        {mix.length > 0 && (
          <>
            <PuzzleTypeBar mix={mix} />
            <div className="flex min-w-0 items-center gap-1.5 text-[11px] leading-4 text-muted-foreground">
              <RatingRangeText range={subset.ratingRange} />
              {hasRating && <span aria-hidden="true">·</span>}
              <span className="truncate">{formatSubsetDate(subset)}</span>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
