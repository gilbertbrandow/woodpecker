import type * as React from 'react'
import { formatSignedPercent } from '../../lib/format'

function deltaColorClass(delta: number): string {
  if (delta > 0) return 'text-green-600 dark:text-green-400'
  if (delta < 0) return 'text-red-600 dark:text-red-400'
  return 'text-muted-foreground'
}

export function formatDelta(delta: number | null): React.ReactElement {
  if (delta === null) return <span className="text-muted-foreground">—</span>
  return (
    <span className={`tabular-nums text-xs ${deltaColorClass(delta)}`}>
      {formatSignedPercent(delta)}
    </span>
  )
}
