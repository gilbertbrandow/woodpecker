import type * as React from 'react'
import { Tooltip, TooltipTrigger, TooltipContent } from './ui/tooltip'

interface ProgressBarProps {
  value: number
  tooltipLabel: string
  className?: string
}

export function ProgressBar({
  value,
  tooltipLabel,
  className = 'w-32',
}: ProgressBarProps): React.ReactElement {
  const clamped = Math.min(100, Math.max(0, value))
  return (
    <Tooltip delayDuration={100}>
      <TooltipTrigger asChild>
        {/* eslint-disable-next-line jsx-a11y-x/click-events-have-key-events, jsx-a11y-x/no-static-element-interactions -- only stops the click reaching a clickable table row; the bar has no action of its own */}
        <div
          className={`${className} shrink-0 cursor-default`}
          onClick={(e) => { e.stopPropagation(); }}
        >
          <div className="h-1.5 rounded-full bg-foreground/15">
            <div
              className="h-full rounded-full bg-[hsl(var(--chart-1))] transition-all"
              // eslint-disable-next-line woodpecker/no-style-prop -- bar width is the live progress percentage
              style={{ width: `${clamped}%` }}
            />
          </div>
        </div>
      </TooltipTrigger>
      <TooltipContent>{tooltipLabel}</TooltipContent>
    </Tooltip>
  )
}
