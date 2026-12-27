import * as Sentry from '@sentry/react'

export const TRACES_SAMPLE_RATE = 1.0

export const TRACE_PROPAGATION_TARGETS: (string | RegExp)[] = [/woodpeckerchess\.com/, /localhost/]

export function resolveRelease(raw: unknown): string | undefined {
  return typeof raw === 'string' && raw.trim() !== '' ? raw.trim() : undefined
}

export function initSentry(router: unknown): void {
  Sentry.init({
    dsn: import.meta.env.VITE_SENTRY_DSN,
    enabled: Boolean(import.meta.env.VITE_SENTRY_DSN),
    environment: import.meta.env.MODE,
    release: resolveRelease(import.meta.env.VITE_SENTRY_RELEASE),
    integrations: [
      Sentry.tanstackRouterBrowserTracingIntegration(router),
      Sentry.webVitalsIntegration(),
    ],
    tracesSampleRate: TRACES_SAMPLE_RATE,
    tracePropagationTargets: TRACE_PROPAGATION_TARGETS,
  })
}
