import '@lichess-org/chessground/assets/chessground.base.css'
import { useEffectEvent, useLayoutEffect, useRef } from 'react'
import { Chessground as createChessground } from '@lichess-org/chessground'
import type { Api } from '@lichess-org/chessground/api'
import type { Config } from '@lichess-org/chessground/config'

interface ChessgroundProps {
  config: Config
  apiRef: React.RefObject<Api | null>
}

export function Chessground({ config, apiRef }: ChessgroundProps): React.ReactElement {
  const elementRef = useRef<HTMLDivElement>(null)
  const readConfig = useEffectEvent(() => config)

  useLayoutEffect(() => {
    const element = elementRef.current
    if (!element) return
    const api = createChessground(element, readConfig())
    apiRef.current = api
    return () => {
      api.destroy()
      apiRef.current = null
    }
  }, [apiRef])

  useLayoutEffect(() => {
    apiRef.current?.set(config)
  }, [apiRef, config])

  return <div ref={elementRef} className="h-full w-full" />
}
