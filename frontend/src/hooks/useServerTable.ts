import { useCallback, useState } from 'react'

export function useServerTable(): { refreshKey: number; refetch: () => void } {
  const [refreshKey, setRefreshKey] = useState(0)
  const refetch = useCallback(() => { setRefreshKey((k) => k + 1) }, [])
  return { refreshKey, refetch }
}
