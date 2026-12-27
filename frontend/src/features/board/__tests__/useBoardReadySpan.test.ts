import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook } from '@testing-library/react'
import * as Sentry from '@sentry/react'
import { useBoardReadySpan, BOARD_READY_SPAN_NAME, BOARD_READY_SPAN_OP } from '../useBoardReadySpan'

interface FakeSpan {
  setAttribute: ReturnType<typeof vi.fn>
  end: ReturnType<typeof vi.fn>
}

vi.mock('@sentry/react', () => ({
  startInactiveSpan: vi.fn(),
}))

function makeSpan(): FakeSpan {
  return { setAttribute: vi.fn(), end: vi.fn() }
}

describe('useBoardReadySpan', () => {
  let spans: FakeSpan[]

  beforeEach(() => {
    spans = []
    vi.mocked(Sentry.startInactiveSpan).mockImplementation(() => {
      const span = makeSpan()
      spans.push(span)
      return span as unknown as Sentry.Span
    })
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      cb(0)
      return 1
    })
    vi.stubGlobal('cancelAnimationFrame', vi.fn())
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.clearAllMocks()
  })

  it('starts a board.ready span on mount and keeps it open while not ready', () => {
    renderHook(() => { useBoardReadySpan(1, false, 'loading'); })
    expect(Sentry.startInactiveSpan).toHaveBeenCalledWith({ name: BOARD_READY_SPAN_NAME, op: BOARD_READY_SPAN_OP })
    expect(spans[0]?.end).not.toHaveBeenCalled()
  })

  it('ends the span with the mode once the board is ready', () => {
    const { rerender } = renderHook(({ ready, mode }) => { useBoardReadySpan(1, ready, mode); }, {
      initialProps: { ready: false, mode: 'loading' },
    })
    rerender({ ready: true, mode: 'focus' })
    const span = spans[0]
    expect(span.setAttribute).toHaveBeenCalledWith('board.ready.abandoned', false)
    expect(span.setAttribute).toHaveBeenCalledWith('board.mode', 'focus')
    expect(span.end).toHaveBeenCalledTimes(1)
  })

  it('marks the span abandoned when unmounted before the board is ready', () => {
    const { unmount } = renderHook(() => { useBoardReadySpan(1, false, 'loading'); })
    unmount()
    const span = spans[0]
    expect(span.setAttribute).toHaveBeenCalledWith('board.ready.abandoned', true)
    expect(span.end).toHaveBeenCalledTimes(1)
  })

  it('does not abandon a span that already ended when unmounting', () => {
    const { unmount } = renderHook(() => { useBoardReadySpan(1, true, 'focus'); })
    unmount()
    expect(spans[0]?.end).toHaveBeenCalledTimes(1)
    expect(spans[0]?.setAttribute).not.toHaveBeenCalledWith('board.ready.abandoned', true)
  })

  it('starts a fresh span when the training item changes', () => {
    const { rerender } = renderHook(({ key, ready }) => { useBoardReadySpan(key, ready, 'focus'); }, {
      initialProps: { key: 1, ready: true },
    })
    rerender({ key: 2, ready: false })
    expect(spans).toHaveLength(2)
    expect(spans[1]?.end).not.toHaveBeenCalled()
  })
})
