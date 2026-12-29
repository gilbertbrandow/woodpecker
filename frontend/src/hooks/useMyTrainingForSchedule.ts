import { useCallback, useEffect, useState } from 'react'
import { api, type MyTrainingSummary } from '../lib/api'

interface LoadedTraining {
  key: string
  training: MyTrainingSummary | null
}

export interface MyTrainingForSchedule {
  myTraining: MyTrainingSummary | null | undefined
  reload: () => void
}

export function useMyTrainingForSchedule(scheduleId: number, locked: boolean): MyTrainingForSchedule {
  const [loaded, setLoaded] = useState<LoadedTraining | null>(null)
  const [reloadCount, setReloadCount] = useState(0)
  const key = `${String(scheduleId)}:${String(reloadCount)}`

  useEffect(() => {
    if (!locked) return
    let cancelled = false
    api.training
      .listMine()
      .then((list) => {
        if (!cancelled) setLoaded({ key, training: list.find((t) => t.scheduleId === scheduleId) ?? null })
      })
      .catch(() => {
        if (!cancelled) setLoaded({ key, training: null })
      })
    return () => { cancelled = true }
  }, [scheduleId, locked, key])

  const reload = useCallback((): void => { setReloadCount((n) => n + 1) }, [])

  return { myTraining: loaded?.key === key ? loaded.training : undefined, reload }
}
