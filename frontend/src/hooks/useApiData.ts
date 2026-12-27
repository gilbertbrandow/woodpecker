import { useState, useEffect, useEffectEvent } from 'react'
import { ignoreHandledError } from '../lib/noop'

export function useApiData<T>(fetch: () => Promise<T>): { data: T | null; loading: boolean } {
  const [data, setData] = useState<T | null>(null)
  const [loading, setLoading] = useState(true)
  const runFetch = useEffectEvent(fetch)

  useEffect(() => {
    let cancelled = false
    runFetch()
      .then((result) => { if (!cancelled) setData(result) })
      .catch(ignoreHandledError)
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [])

  return { data, loading }
}
