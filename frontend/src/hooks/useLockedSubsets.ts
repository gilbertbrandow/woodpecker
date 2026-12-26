import { useEffect, useState } from 'react'
import { api, type Subset } from '../lib/api'

const ALL_LOCKED = 1000

export function useLockedSubsets(): { subsets: Subset[]; loading: boolean } {
  const [subsets, setSubsets] = useState<Subset[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelled = false
    api.subsets
      .listLocked(ALL_LOCKED)
      .then((r) => {
        if (!cancelled) setSubsets(r.items)
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  return { subsets, loading }
}
