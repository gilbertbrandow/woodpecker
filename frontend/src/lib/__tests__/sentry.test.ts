import { describe, it, expect, vi, beforeEach } from 'vitest'
import * as Sentry from '@sentry/react'
import { initSentry, resolveRelease, TRACES_SAMPLE_RATE } from '../sentry'

vi.mock('@sentry/react', () => ({
  init: vi.fn(),
  tanstackRouterBrowserTracingIntegration: vi.fn(() => ({ name: 'TanstackRouterTracing' })),
  webVitalsIntegration: vi.fn(() => ({ name: 'WebVitals' })),
}))

describe('resolveRelease', () => {
  it('returns a trimmed release string', () => {
    expect(resolveRelease(' v0.9.17 ')).toBe('v0.9.17')
  })

  it.each([undefined, null, '', '   ', 42])('returns undefined for %s', (raw) => {
    expect(resolveRelease(raw)).toBeUndefined()
  })
})

describe('initSentry', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('samples every trace', () => {
    expect(TRACES_SAMPLE_RATE).toBe(1)
    initSentry({})
    expect(Sentry.init).toHaveBeenCalledWith(expect.objectContaining({ tracesSampleRate: 1 }))
  })

  it('instruments the router passed in and registers web vitals', () => {
    const router = { id: 'router' }
    initSentry(router)
    expect(Sentry.tanstackRouterBrowserTracingIntegration).toHaveBeenCalledWith(router)
    expect(Sentry.webVitalsIntegration).toHaveBeenCalled()
    const config = vi.mocked(Sentry.init).mock.calls[0]?.[0]
    expect(config?.integrations).toEqual([{ name: 'TanstackRouterTracing' }, { name: 'WebVitals' }])
  })

  it('propagates traces to the app origin and localhost', () => {
    initSentry({})
    const config = vi.mocked(Sentry.init).mock.calls[0]?.[0]
    const targets = config?.tracePropagationTargets ?? []
    expect(targets.some((t) => t instanceof RegExp && t.test('https://woodpeckerchess.com/api'))).toBe(true)
    expect(targets.some((t) => t instanceof RegExp && t.test('http://localhost:8000'))).toBe(true)
  })
})
