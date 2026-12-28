import type * as React from 'react'
import { RotateCcw } from 'lucide-react'
import { cn } from '../../lib/utils'

interface TryCountBannerProps {
  current: number
  max: number
  compact?: boolean
}

export function TryCountBanner({ current, max, compact = false }: TryCountBannerProps): React.ReactElement {
  const isLastTry = current >= max
  return (
    <div className={cn('rounded-lg border border-border text-foreground', compact ? 'px-3 py-2' : 'p-4')}>
      <div className="flex items-center gap-2">
        <RotateCcw className={cn('shrink-0', compact ? 'h-3 w-3' : 'h-4 w-4')} />
        <span className={cn('font-medium', compact ? 'text-xs' : 'text-sm')}>Try {current} of {max}</span>
        <span className="ml-auto flex gap-1" aria-hidden="true">
          {Array.from({ length: max }, (_, i) => (
            <span
              key={i}
              className={cn('h-1.5 w-1.5 rounded-full', i < current ? 'bg-foreground' : 'bg-muted-foreground/30')}
            />
          ))}
        </span>
      </div>
      <p className={cn('opacity-75', compact ? 'mt-1 text-[10px]' : 'mt-1.5 text-xs')}>
        {isLastTry ? 'Won\u2019t return if missed' : 'Returns later if missed'}
      </p>
    </div>
  )
}
