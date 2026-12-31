import type * as React from 'react'
import { cn } from '../lib/utils'
import { rendersContent } from '../lib/reactNode'

const COLUMNS_BY_COUNT: Record<number, string> = {
  1: 'grid-cols-1 w-fit min-w-48',
  2: 'grid-cols-2',
  3: 'grid-cols-1 sm:grid-cols-3',
  4: 'grid-cols-2 sm:grid-cols-4',
}

const WIDE_COLUMNS = 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-4'

export function statGroupColumns(count: number): string {
  return COLUMNS_BY_COUNT[count] ?? WIDE_COLUMNS
}

export interface StatItem {
  label: string
  value: React.ReactNode
  detail?: React.ReactNode
}

interface StatGroupProps {
  stats: StatItem[]
  className?: string
}

export function StatGroup({ stats, className }: StatGroupProps): React.ReactElement {
  return (
    <dl
      className={cn(
        'grid overflow-hidden rounded-lg border bg-card',
        statGroupColumns(stats.length),
        className,
      )}
    >
      {stats.map((stat) => (
        <div key={stat.label} className="flex min-w-0 flex-col gap-1 px-5 py-4 shadow-[1px_0_0_0_var(--color-border),0_1px_0_0_var(--color-border)]">
          <dt className="text-xs text-muted-foreground">{stat.label}</dt>
          <dd className="text-2xl font-semibold tabular-nums">{stat.value}</dd>
          {rendersContent(stat.detail) && (
            <dd className="text-xs text-muted-foreground">{stat.detail}</dd>
          )}
        </div>
      ))}
    </dl>
  )
}
