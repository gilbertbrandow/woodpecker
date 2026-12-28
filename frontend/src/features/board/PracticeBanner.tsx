import type * as React from 'react'
import { CircleOff } from 'lucide-react'
import { cn } from '../../lib/utils'

export function PracticeBanner({ compact = false }: { compact?: boolean }): React.ReactElement {
  return (
    <div className={cn(
      'rounded-lg border border-amber-600/30 bg-amber-50 text-amber-800 dark:border-amber-600/30 dark:bg-amber-900/20 dark:text-amber-400',
      compact ? 'px-3 py-2' : 'p-4',
    )}>
      <div className="flex items-center gap-2">
        <CircleOff className={cn('shrink-0', compact ? 'h-3 w-3' : 'h-4 w-4')} />
        <span className={cn('font-medium', compact ? 'text-xs' : 'text-sm')}>Practice attempt</span>
      </div>
      <p className={cn('opacity-75', compact ? 'mt-1 text-[10px]' : 'mt-1.5 text-xs')}>This attempt won&apos;t count towards your score.</p>
    </div>
  )
}
