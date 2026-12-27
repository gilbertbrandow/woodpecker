import { useEffect, useState } from 'react'

export function useChartsReady(): boolean {
  const [ready, setReady] = useState(false)
  useEffect(() => {
    const frame = requestAnimationFrame(() => { setReady(true) })
    return () => { cancelAnimationFrame(frame) }
  }, [])
  return ready
}
