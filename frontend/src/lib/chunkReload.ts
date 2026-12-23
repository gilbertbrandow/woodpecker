const STORAGE_KEY = 'chunk-reload-at'
const MIN_INTERVAL_MS = 10_000

type MinimalStorage = Pick<Storage, 'getItem' | 'setItem'>

export function shouldReloadForChunkError(storage: MinimalStorage, now: number): boolean {
  try {
    const raw = storage.getItem(STORAGE_KEY)
    const last = raw === null ? Number.NaN : Number(raw)
    if (Number.isFinite(last) && now - last < MIN_INTERVAL_MS) return false
    storage.setItem(STORAGE_KEY, String(now))
    return true
  } catch {
    return false
  }
}

export function registerChunkErrorReload(target: Window = window): void {
  target.addEventListener('vite:preloadError', (event) => {
    if (!shouldReloadForChunkError(target.sessionStorage, Date.now())) return
    event.preventDefault()
    target.location.reload()
  })
}
