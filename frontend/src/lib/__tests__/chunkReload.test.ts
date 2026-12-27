import { describe, it, expect, vi } from 'vitest'
import { shouldReloadForChunkError, registerChunkErrorReload } from '../chunkReload'

function makeStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial))
  return {
    getItem: vi.fn((key: string) => data.get(key) ?? null),
    setItem: vi.fn((key: string, value: string) => { data.set(key, value) }),
  }
}

describe('shouldReloadForChunkError', () => {
  it('allows the first reload and records the time', () => {
    const storage = makeStorage()
    expect(shouldReloadForChunkError(storage, 50_000)).toBe(true)
    expect(storage.setItem).toHaveBeenCalledWith('chunk-reload-at', '50000')
  })

  it('blocks a second reload within ten seconds', () => {
    const storage = makeStorage({ 'chunk-reload-at': '50000' })
    expect(shouldReloadForChunkError(storage, 55_000)).toBe(false)
    expect(storage.setItem).not.toHaveBeenCalled()
  })

  it('allows a reload again after ten seconds', () => {
    const storage = makeStorage({ 'chunk-reload-at': '50000' })
    expect(shouldReloadForChunkError(storage, 60_001)).toBe(true)
  })

  it('treats a corrupt stored value as no previous reload', () => {
    const storage = makeStorage({ 'chunk-reload-at': 'not-a-number' })
    expect(shouldReloadForChunkError(storage, 1_000)).toBe(true)
  })

  it('does not reload when storage is unavailable', () => {
    const storage = {
      getItem: vi.fn(() => { throw new Error('denied') }),
      setItem: vi.fn(),
    }
    expect(shouldReloadForChunkError(storage, 1_000)).toBe(false)
  })
})

describe('registerChunkErrorReload', () => {
  function makeTarget(storage: ReturnType<typeof makeStorage>) {
    const listeners: ((event: Event) => void)[] = []
    const reload = vi.fn()
    const target = {
      addEventListener: vi.fn((_type: string, cb: (event: Event) => void) => { listeners.push(cb) }),
      sessionStorage: storage,
      location: { reload },
    } as unknown as Window
    return { target, listeners, reload }
  }

  it('reloads once and cancels the error on a preload failure', () => {
    const { target, listeners, reload } = makeTarget(makeStorage())
    registerChunkErrorReload(target)
    const preventDefault = vi.fn()
    const event = { preventDefault } as unknown as Event
    listeners[0](event)
    expect(preventDefault).toHaveBeenCalled()
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('lets the error surface when a reload just happened', () => {
    const { target, listeners, reload } = makeTarget(makeStorage({ 'chunk-reload-at': String(Date.now()) }))
    registerChunkErrorReload(target)
    const preventDefault = vi.fn()
    const event = { preventDefault } as unknown as Event
    listeners[0](event)
    expect(preventDefault).not.toHaveBeenCalled()
    expect(reload).not.toHaveBeenCalled()
  })
})
