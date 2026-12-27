import type * as React from 'react'
import { Check, X } from 'lucide-react'
import type { MoveFeedbackResult, Orientation } from './boardPage.helpers'

interface MoveStatusCardProps {
  lastMoveResult: MoveFeedbackResult | null
  turnToMove: Orientation
  kingPieceUrl: string
  darkKingPieceUrl: string
  compact?: boolean
}

export function MoveStatusCard({ lastMoveResult, turnToMove, kingPieceUrl, darkKingPieceUrl, compact = false }: MoveStatusCardProps): React.ReactElement {
  const turnLabel = turnToMove === 'white' ? 'White' : 'Black'

  let title = `${turnLabel} to move`
  let help = `Find the best move for ${turnToMove}.`
  let bgClass = 'border-border bg-muted/30'
  let icon: React.ReactNode = (
    <>
      <img
        src={kingPieceUrl}
        alt={`${turnLabel} king`}
        className="h-10 w-10 shrink-0 object-contain transition-opacity duration-150 dark:hidden"
        draggable={false}
      />
      <img
        src={darkKingPieceUrl}
        alt={`${turnLabel} king`}
        className="hidden h-10 w-10 shrink-0 object-contain transition-opacity duration-150 dark:block dark:[filter:grayscale(1)_brightness(1.3)_invert(1)]"
        draggable={false}
      />
    </>
  )

  if (lastMoveResult === 'correct') {
    title = 'Correct move'
    help = 'Find the next move...'
    bgClass = 'border-emerald-600/20 bg-emerald-500/8'
    icon = (
      <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-emerald-600/30 bg-emerald-500/20 text-emerald-700 dark:text-emerald-300">
        <Check className="h-4 w-4" strokeWidth={2.5} />
      </span>
    )
  } else if (lastMoveResult === 'wrong') {
    title = 'Wrong, try again'
    help = 'Try another move in the position.'
    bgClass = 'border-red-600/20 bg-red-500/8'
    icon = (
      <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-red-600/30 bg-red-500/20 text-red-700 dark:text-red-300">
        <X className="h-4 w-4" strokeWidth={2.5} />
      </span>
    )
  }

  if (compact) {
    return (
      <div className={`flex items-center gap-2.5 rounded-lg border px-3 py-2 ${bgClass}`}>
        {icon}
        <span className="text-sm font-medium leading-tight">{title}</span>
      </div>
    )
  }

  return (
    <div className={`rounded-lg border px-3 py-4 ${bgClass}`}>
      <div className="flex items-center gap-3">
        {icon}
        <div className="flex min-w-0 flex-col gap-1">
          <span className="text-sm font-semibold leading-tight">{title}</span>
          <span className="text-xs text-muted-foreground leading-tight">{help}</span>
        </div>
      </div>
    </div>
  )
}
