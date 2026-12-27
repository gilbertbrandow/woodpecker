import { useState, useMemo, useCallback } from 'react'
import type { RunTrainingItemOverview, OverviewAttemptView } from '../../lib/api'

interface UseOverviewAttemptSelectionParams {
  overviewData: RunTrainingItemOverview | null
  runTrainingItemId: number
  requestedAttemptId: number | null
  onUrlAttemptChange: (attemptId: number | null, replace: boolean) => void
}

export interface OverviewAttemptSelectionResult {
  selectedAttemptId: number | null
  selectedAttempt: OverviewAttemptView | null
  allAttempts: OverviewAttemptView[]
  handleSelectAttempt: (attemptId: number) => void
}

function resolveAttemptId(
  overviewData: RunTrainingItemOverview | null,
  attempts: OverviewAttemptView[],
  requestedAttemptId: number | null,
): number | null {
  if (!overviewData) return null
  const requestedIsValid = requestedAttemptId !== null && attempts.some((a) => a.id === requestedAttemptId)
  return requestedIsValid ? requestedAttemptId : overviewData.selectedAttemptId
}

export function useOverviewAttemptSelection({
  overviewData,
  runTrainingItemId,
  requestedAttemptId,
  onUrlAttemptChange,
}: UseOverviewAttemptSelectionParams): OverviewAttemptSelectionResult {
  const allAttempts = useMemo((): OverviewAttemptView[] => {
    if (!overviewData) return []
    return overviewData.attempts.filter((a) => a.status !== 'in_progress')
  }, [overviewData])

  const [selectedAttemptId, setSelectedAttemptId] = useState<number | null>(
    () => resolveAttemptId(overviewData, allAttempts, requestedAttemptId),
  )
  const [syncedFrom, setSyncedFrom] = useState({ overviewData, requestedAttemptId, runTrainingItemId })
  const sourceChanged = syncedFrom.overviewData !== overviewData || syncedFrom.requestedAttemptId !== requestedAttemptId
  const itemChanged = syncedFrom.runTrainingItemId !== runTrainingItemId
  if (sourceChanged || itemChanged) {
    setSyncedFrom({ overviewData, requestedAttemptId, runTrainingItemId })
    if (sourceChanged && overviewData) {
      setSelectedAttemptId(resolveAttemptId(overviewData, allAttempts, requestedAttemptId))
    } else if (itemChanged) {
      setSelectedAttemptId(null)
    }
  }

  const selectedAttempt = useMemo(
    () => allAttempts.find((a) => a.id === selectedAttemptId) ?? null,
    [allAttempts, selectedAttemptId],
  )

  const handleSelectAttempt = useCallback(
    (aId: number): void => {
      if (aId === selectedAttemptId) return
      setSelectedAttemptId(aId)
      onUrlAttemptChange(aId, false)
    },
    [selectedAttemptId, onUrlAttemptChange],
  )

  return { selectedAttemptId, selectedAttempt, allAttempts, handleSelectAttempt }
}
