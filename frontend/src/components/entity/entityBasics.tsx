import { Link } from '@tanstack/react-router'
import type { Training } from '../../lib/api'
import { formatNumber } from '../../lib/utils'
import type { EntityBasic } from './EntityHeader'

export function subsetBasic(id: number, name: string, puzzleCount: number): EntityBasic {
  return {
    label: 'Subset',
    concept: 'Subset',
    value: name,
    detail: `(${formatNumber(puzzleCount)} puzzles)`,
    link: (children, className) => <Link to="/app/subsets/$subsetId" params={{ subsetId: String(id) }} className={className}>{children}</Link>,
  }
}

export function scheduleBasic(id: number, name: string): EntityBasic {
  return {
    label: 'Schedule',
    concept: 'Schedule',
    value: name,
    link: (children, className) => <Link to="/app/schedules/$scheduleId" params={{ scheduleId: String(id) }} className={className}>{children}</Link>,
  }
}

export function trainingBasic(training: Training): EntityBasic {
  return {
    label: 'Training',
    owner: training.owner,
    value: training.owner.displayName,
    link: (children, className) => <Link to="/app/training/$trainingId" params={{ trainingId: String(training.id) }} className={className}>{children}</Link>,
  }
}
