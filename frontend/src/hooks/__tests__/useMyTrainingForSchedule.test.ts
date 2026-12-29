import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, waitFor, act } from '@testing-library/react'
import { api, type MyTrainingSummary } from '../../lib/api'
import { useMyTrainingForSchedule } from '../useMyTrainingForSchedule'

vi.mock('../../lib/api', () => ({
  api: { training: { listMine: vi.fn() } },
}))

const listMine = vi.mocked(api.training.listMine)

function summary(id: number, scheduleId: number): MyTrainingSummary {
  return {
    id,
    scheduleId,
    scheduleName: 'Schedule',
    subsetId: 1,
    status: 'in_progress',
    totalRuns: 5,
    completedPuzzles: 0,
    totalPuzzles: 50,
    startedAt: '2026-12-29T00:00:00Z',
    completedAt: null,
    abortedAt: null,
    trainingState: { state: 'not_started', nextRunIndex: 0, totalRuns: 5 },
  }
}

describe('useMyTrainingForSchedule', () => {
  beforeEach(() => {
    listMine.mockReset()
  })

  it('does not look up trainings while the schedule is a draft', () => {
    const { result } = renderHook(() => useMyTrainingForSchedule(3, false))
    expect(listMine).not.toHaveBeenCalled()
    expect(result.current.myTraining).toBeUndefined()
  })

  it('settles on no training once a draft schedule becomes locked', async () => {
    listMine.mockResolvedValue([summary(9, 1)])
    const { result, rerender } = renderHook(
      ({ locked }) => useMyTrainingForSchedule(3, locked),
      { initialProps: { locked: false } },
    )
    rerender({ locked: true })
    await waitFor(() => { expect(result.current.myTraining).toBeNull() })
    expect(listMine).toHaveBeenCalledTimes(1)
  })

  it('finds the training for this schedule', async () => {
    listMine.mockResolvedValue([summary(9, 1), summary(10, 3)])
    const { result } = renderHook(() => useMyTrainingForSchedule(3, true))
    await waitFor(() => { expect(result.current.myTraining?.id).toBe(10) })
  })

  it('settles on no training when the lookup fails', async () => {
    listMine.mockRejectedValue(new Error('offline'))
    const { result } = renderHook(() => useMyTrainingForSchedule(3, true))
    await waitFor(() => { expect(result.current.myTraining).toBeNull() })
  })

  it('looks up again on reload', async () => {
    listMine.mockResolvedValueOnce([]).mockResolvedValueOnce([summary(10, 3)])
    const { result } = renderHook(() => useMyTrainingForSchedule(3, true))
    await waitFor(() => { expect(result.current.myTraining).toBeNull() })
    act(() => { result.current.reload() })
    await waitFor(() => { expect(result.current.myTraining?.id).toBe(10) })
  })
})
