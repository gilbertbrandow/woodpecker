import * as React from 'react'
import * as Sentry from '@sentry/react'

export const BOARD_READY_SPAN_NAME = 'board.ready'
export const BOARD_READY_SPAN_OP = 'ui.board.ready'

export function useBoardReadySpan(key: number | null | undefined, ready: boolean, mode: string): void {
  const spanRef = React.useRef<Sentry.Span | null>(null)
  const modeRef = React.useRef(mode)
  modeRef.current = mode

  React.useEffect(() => {
    const span = Sentry.startInactiveSpan({ name: BOARD_READY_SPAN_NAME, op: BOARD_READY_SPAN_OP })
    spanRef.current = span
    return () => {
      if (spanRef.current !== span) return
      spanRef.current = null
      span.setAttribute('board.ready.abandoned', true)
      span.end()
    }
  }, [key])

  React.useEffect(() => {
    if (!ready) return
    const frame = requestAnimationFrame(() => {
      const span = spanRef.current
      if (!span) return
      spanRef.current = null
      span.setAttribute('board.ready.abandoned', false)
      span.setAttribute('board.mode', modeRef.current)
      span.end()
    })
    return () => cancelAnimationFrame(frame)
  }, [ready, key])
}
