import type * as React from 'react'
import { RotateCcw } from 'lucide-react'
import { cn } from '../../lib/utils'

interface TryCountBannerProps {
  current: number
  max: number
}

export function TryCountBanner({ current, max }: TryCountBannerProps): React.ReactElement {
  const isLastTry = current >= max
  return (
    <div className="rounded-lg border border-border p-4 text-foreground">
      <div className="flex items-center gap-2">
        <RotateCcw className="h-4 w-4 shrink-0" />
        <span className="text-sm font-medium">Try {current} of {max}</span>
        <span className="ml-auto flex gap-1" aria-hidden="true">
          {Array.from({ length: max }, (_, i) => (
            <span
              key={i}
              className={cn('h-1.5 w-1.5 rounded-full', i < current ? 'bg-foreground' : 'bg-muted-foreground/30')}
            />
          ))}
        </span>
      </div>
      <p className="mt-1.5 text-xs opacity-75">
        {isLastTry ? 'Won\u2019t return if missed' : 'Returns later if missed'}
      </p>
    </div>
  )
}
