import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { currentBundlePath, startVersionCheck, type VersionCheckEnv } from '../versionCheck'
import { noop } from '../noop'

type NavigationListener = (event: { toLocation: { href: string }; pathChanged: boolean }) => void

const LIVE_BUNDLE = '/assets/index-TQRMMCLF.js'

function setBundle(src: string | null): void {
  document.head.innerHTML = src ? `<script type="module" crossorigin src="${src}"></script>` : ''
}

function setup(servedHtml: () => Promise<Response>) {
  let listener: NavigationListener = noop
  let tick: () => void = noop
  const router = {
    subscribe: vi.fn((_event: 'onBeforeNavigate', fn: NavigationListener) => {
      listener = fn
      return noop
    }),
  }
  const replace = vi.fn<(url: string | URL) => void>()
  const env: VersionCheckEnv = {
    document,
    location: { origin: 'https://woodpeckerchess.com', replace },
    fetch: vi.fn(servedHtml),
    setInterval: (handler) => {
      tick = handler
      return 1
    },
    clearInterval: noop,
  }
  const stop = startVersionCheck(router, env)
  return {
    env: { ...env, location: { replace } },
    stop,
    navigate: (href: string, pathChanged = true) => { listener({ toLocation: { href }, pathChanged }); },
    poll: async () => {
      tick()
      await vi.waitFor(() => { expect(env.fetch).toHaveBeenCalled(); })
      await settle()
    },
  }
}

const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0))

const html = (bundle: string) => () => Promise.resolve(new Response(`<script src="${bundle}"></script>`))

describe('currentBundlePath', () => {
  it('finds the dash-hashed bundle Vite emits', () => {
    setBundle(LIVE_BUNDLE)
    expect(currentBundlePath(document, 'https://woodpeckerchess.com')).toBe(LIVE_BUNDLE)
  })

  it('returns null when no hashed bundle is loaded', () => {
    setBundle('/src/main.tsx')
    expect(currentBundlePath(document, 'https://woodpeckerchess.com')).toBeNull()
  })
})

describe('startVersionCheck', () => {
  beforeEach(() => { setBundle(LIVE_BUNDLE); })
  afterEach(() => { setBundle(null); })

  it('loads the next page in full once a new release is served', async () => {
    const t = setup(html('/assets/index-NEWHASH1.js'))
    await t.poll()
    t.navigate('/app/schedules?status=is,locked')
    expect(t.env.location.replace).toHaveBeenCalledWith('/app/schedules?status=is,locked')
  })

  it('keeps client-side navigation while the release is unchanged', async () => {
    const t = setup(html(LIVE_BUNDLE))
    await t.poll()
    t.navigate('/app/schedules')
    expect(t.env.location.replace).not.toHaveBeenCalled()
  })

  it('does not reload when only the search params change', async () => {
    const t = setup(html('/assets/index-NEWHASH1.js'))
    await t.poll()
    t.navigate('/app/schedules?status=is,locked', false)
    expect(t.env.location.replace).not.toHaveBeenCalled()
  })

  it('ignores a failed index.html response', async () => {
    const t = setup(() => Promise.resolve(new Response('', { status: 502 })))
    await t.poll()
    t.navigate('/app/schedules')
    expect(t.env.location.replace).not.toHaveBeenCalled()
  })

  it('checks as soon as the tab becomes visible again', async () => {
    const t = setup(html('/assets/index-NEWHASH1.js'))
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
    document.dispatchEvent(new Event('visibilitychange'))
    await vi.waitFor(() => { expect(t.env.fetch).toHaveBeenCalledWith('/index.html', { cache: 'no-store' }); })
    await settle()
    t.navigate('/app')
    expect(t.env.location.replace).toHaveBeenCalledWith('/app')
    t.stop()
  })

  it('does nothing in development, where the bundle has no hash', () => {
    setBundle('/src/main.tsx')
    const t = setup(html('/assets/index-NEWHASH1.js'))
    t.navigate('/app')
    expect(t.env.fetch).not.toHaveBeenCalled()
    expect(t.env.location.replace).not.toHaveBeenCalled()
  })
})
