import { Clock, ClockArrowDown, ClockArrowUp } from 'lucide-react'

export type TimeTargetState = 'fast' | 'in_window' | 'missed'

export const TIME_TARGET_BADGES: Record<TimeTargetState, { classes: string; label: string; Icon: typeof Clock; tooltip: string }> = {
  fast: {
    classes: 'border-stone-400/30 bg-stone-500/10 text-stone-600 dark:text-stone-400',
    label: 'Hasty',
    Icon: ClockArrowUp,
    tooltip: 'Solved puzzle faster than target',
  },
  in_window: {
    classes: 'border-green-600/20 bg-green-500/15 text-green-700 dark:text-green-400',
    label: 'Time',
    Icon: Clock,
    tooltip: 'Completed within target time',
  },
  missed: {
    classes: 'border-amber-600/30 bg-amber-500/10 text-amber-700 dark:text-amber-400',
    label: 'Too slow',
    Icon: ClockArrowDown,
    tooltip: 'Solved puzzle slower than target',
  },
}
