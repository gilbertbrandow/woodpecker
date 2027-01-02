import * as React from 'react'
import { api, type TrainingDetailStatus } from '../lib/api'
import { ignoreHandledError } from '../lib/noop'

export function useTrainingDetailStatus(trainingId: number | null): TrainingDetailStatus | null {
  const [status, setStatus] = React.useState<{ id: number; value: TrainingDetailStatus } | null>(null)

  React.useEffect(() => {
    if (trainingId === null) return
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone
    api.training
      .getDetailStatus(trainingId, tz)
      .then((value) => { setStatus({ id: trainingId, value }) })
      .catch(ignoreHandledError)
  }, [trainingId])

  return status?.id === trainingId ? status.value : null
}
