export interface CalendarTick { timeMs: number; shortLabel: string }

function formatCalendarLabel(ms: number): string {
  return new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
}

export function buildCalendarTicks(startMs: number, endMs: number, n = 7): CalendarTick[] {
  const spanMs = endMs - startMs
  return Array.from({ length: n }, (_, i) => {
    const t = Math.round(startMs + (i * spanMs) / (n - 1))
    return { timeMs: t, shortLabel: formatCalendarLabel(t) }
  })
}
