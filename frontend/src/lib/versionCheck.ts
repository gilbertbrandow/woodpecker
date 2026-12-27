import { noop } from './noop'
const POLL_INTERVAL_MS = 5 * 60 * 1000
const MAIN_BUNDLE = /\/assets\/index[-.][^/]+\.js$/

interface NavigationEvents {
  subscribe: (
    event: 'onBeforeNavigate',
    listener: (event: { toLocation: { href: string }; pathChanged: boolean }) => void,
  ) => () => void
}

export interface VersionCheckEnv {
  document: Document
  location: Pick<Location, 'origin' | 'replace'>
  fetch: (input: string, init: RequestInit) => Promise<Response>
  setInterval: (handler: () => void, ms: number) => number
  clearInterval: (id: number) => void
}

export function currentBundlePath(document: Document, origin: string): string | null {
  for (const el of document.querySelectorAll<HTMLScriptElement>('script[src]')) {
    const pathname = new URL(el.src, origin).pathname
    if (MAIN_BUNDLE.test(pathname)) return pathname
  }
  return null
}

export function startVersionCheck(
  router: NavigationEvents,
  env: VersionCheckEnv = {
    document,
    location: window.location,
    fetch: (input, init) => window.fetch(input, init),
    setInterval: (handler, ms) => window.setInterval(handler, ms),
    clearInterval: (id) => { window.clearInterval(id); },
  },
): () => void {
  const bundlePath = currentBundlePath(env.document, env.location.origin)
  if (!bundlePath) return noop

  let stale = false
  let checking = false

  const check = async (): Promise<void> => {
    if (stale || checking) return
    checking = true
    try {
      const res = await env.fetch('/index.html', { cache: 'no-store' })
      if (!res.ok) return
      const html = await res.text()
      if (!html.includes(bundlePath)) stale = true
    } catch {
      return
    } finally {
      checking = false
    }
  }

  const onVisibilityChange = (): void => {
    if (env.document.visibilityState === 'visible') void check()
  }

  const unsubscribe = router.subscribe('onBeforeNavigate', ({ toLocation, pathChanged }) => {
    if (stale && pathChanged) env.location.replace(toLocation.href)
  })
  const intervalId = env.setInterval(() => void check(), POLL_INTERVAL_MS)
  env.document.addEventListener('visibilitychange', onVisibilityChange)

  return () => {
    unsubscribe()
    env.clearInterval(intervalId)
    env.document.removeEventListener('visibilitychange', onVisibilityChange)
  }
}
