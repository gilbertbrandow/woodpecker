import { Link } from '@tanstack/react-router'
import { Ban, CalendarPlus, Eraser, Lock, Play, Plus, Trash2 } from 'lucide-react'
import type { Concept } from '../ConceptIcon'
import type { ActiveRun } from '../../lib/api'
import { CONCEPT_ICONS } from '../../lib/icons'
import type { EntityAction, OverflowAction } from './EntityPage'

type Reason = string | null

export function continueRunAction(runId: number): EntityAction {
  return {
    label: 'Continue run',
    icon: Play,
    link: (className, children) => <Link to="/app/runs/$runId/solve" params={{ runId: String(runId) }} className={className}>{children}</Link>,
  }
}

export function createScheduleAction(subsetId: number): EntityAction {
  return {
    label: 'Create schedule',
    icon: CalendarPlus,
    link: (className, children) => <Link to="/app/schedules/new" search={{ subsetId }} className={className}>{children}</Link>,
  }
}

export function lockAction(concept: Concept, onConfirm: () => Promise<boolean>, disabledReason: Reason = null): EntityAction {
  return { label: `Lock ${concept.toLowerCase()}`, icon: Lock, confirm: 'lock', onConfirm, disabledReason }
}

export function deleteDraftAction(onConfirm: () => Promise<boolean>): OverflowAction {
  return { label: 'Delete draft', icon: Trash2, confirm: 'delete', onConfirm }
}

export function clearPuzzlesAction(onConfirm: () => Promise<boolean>, disabledReason: Reason): OverflowAction {
  return { label: 'Clear puzzles', icon: Eraser, confirm: 'clear', onConfirm, disabledReason }
}

export function abortTrainingAction(onConfirm: () => Promise<boolean>): OverflowAction {
  return { label: 'Abort training', icon: Ban, confirm: 'abort', onConfirm }
}

export function startTrainingAction(onSelect: () => void, pending: boolean, activeRun: ActiveRun | null, reason: Reason = null): EntityAction {
  const busyElsewhere = activeRun === null ? null : `Finish or abort your run in "${activeRun.scheduleName}" first.`
  return { label: 'Start training', icon: Play, pending, disabledReason: reason ?? busyElsewhere, onSelect }
}

export function myTrainingAction(trainingId: number): EntityAction {
  return {
    label: 'My training',
    icon: CONCEPT_ICONS.Training,
    link: (className, children) => <Link to="/app/training/$trainingId" params={{ trainingId: String(trainingId) }} className={className}>{children}</Link>,
  }
}

export function newTrainingAction(): EntityAction {
  return {
    label: 'New training',
    icon: Plus,
    link: (className, children) => <Link to="/app/training/new" className={className}>{children}</Link>,
  }
}
