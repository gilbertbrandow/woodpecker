import * as React from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { cn } from '../../lib/utils'

const PAGE_FRACTION = 0.8
const EDGE_TOLERANCE_PX = 1
const ARROW_HALF_PX = 14

const FADE_CLASSES = {
  none: '',
  start: '[mask-image:linear-gradient(to_right,#000_var(--pin-start),transparent_var(--pin-start),#000_calc(var(--pin-start)+2.5rem))]',
  end: '[mask-image:linear-gradient(to_left,#000_var(--pin-end),transparent_var(--pin-end),#000_calc(var(--pin-end)+2.5rem))]',
  both: '[mask-image:linear-gradient(to_right,#000_var(--pin-start),transparent_var(--pin-start),#000_calc(var(--pin-start)+2.5rem)),linear-gradient(to_left,#000_var(--pin-end),transparent_var(--pin-end),#000_calc(var(--pin-end)+2.5rem))] [mask-composite:intersect]',
} as const

interface Layout {
  more: { start: boolean; end: boolean }
  pins: { start: number; end: number }
  arrowTop: number
}

const INITIAL: Layout = { more: { start: false, end: false }, pins: { start: 0, end: 0 }, arrowTop: 0 }

export const PIN_START_ATTR = { 'data-side-scroll-pin': 'start' } as const
export const PIN_END_ATTR = { 'data-side-scroll-pin': 'end' } as const

function pinWidth(el: HTMLElement, side: 'start' | 'end'): number {
  const pinned = el.querySelector<HTMLElement>(`[data-side-scroll-pin="${side}"]`)
  if (!pinned) return 0
  const box = el.getBoundingClientRect()
  const cell = pinned.getBoundingClientRect()
  return Math.round(side === 'start' ? cell.right - box.left : box.right - cell.left)
}

function rowGaps(el: HTMLElement, top: number): number[] {
  const rows = [...el.querySelectorAll<HTMLElement>('tr')].map((row) => row.getBoundingClientRect())
  return rows.slice(1).map((row, i) => ((rows[i]?.bottom ?? row.top) + row.top) / 2 - top)
}

function arrowTop(el: HTMLElement): number {
  const box = (el.parentElement ?? el).getBoundingClientRect()
  const low = Math.max(box.top, 0) - box.top + ARROW_HALF_PX
  const high = Math.min(box.bottom, window.innerHeight) - box.top - ARROW_HALF_PX
  const middle = (low + high) / 2
  const visibleGaps = rowGaps(el, box.top).filter((gap) => gap >= low && gap <= high)
  const nearest = visibleGaps.reduce<number | null>((best, gap) => (best === null || Math.abs(gap - middle) < Math.abs(best - middle) ? gap : best), null)
  return Math.round(Math.min(Math.max(nearest ?? middle, ARROW_HALF_PX), box.height - ARROW_HALF_PX))
}

function measureLayout(el: HTMLElement): Layout {
  return {
    more: {
      start: el.scrollLeft > EDGE_TOLERANCE_PX,
      end: el.scrollLeft + el.clientWidth < el.scrollWidth - EDGE_TOLERANCE_PX,
    },
    pins: { start: pinWidth(el, 'start'), end: pinWidth(el, 'end') },
    arrowTop: arrowTop(el),
  }
}

function sameLayout(a: Layout, b: Layout): boolean {
  return a.more.start === b.more.start && a.more.end === b.more.end && a.pins.start === b.pins.start && a.pins.end === b.pins.end && a.arrowTop === b.arrowTop
}

function fadeFor({ start, end }: Layout['more']): keyof typeof FADE_CLASSES {
  if (start && end) return 'both'
  if (start) return 'start'
  if (end) return 'end'
  return 'none'
}

function ScrollButton({ side, onClick }: { side: 'start' | 'end'; onClick: () => void }): React.ReactElement {
  const Icon = side === 'start' ? ChevronLeft : ChevronRight
  return (
    <button
      type="button"
      aria-label={side === 'start' ? 'Scroll left' : 'Scroll right'}
      onClick={onClick}
      className={cn(
        'absolute top-[var(--arrow-top)] z-10 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full border bg-background text-foreground shadow-md hover:bg-muted',
        side === 'start' ? 'left-[max(0.25rem,calc(var(--pin-start)-0.875rem))]' : 'right-[max(0.25rem,calc(var(--pin-end)-0.875rem))]',
      )}
    >
      <Icon className="h-4 w-4" />
    </button>
  )
}

export function SideScroll({ className, children }: { className?: string; children: React.ReactNode }): React.ReactElement {
  const [layout, setLayout] = React.useState<Layout>(INITIAL)
  const scrollerRef = React.useRef<HTMLDivElement | null>(null)

  const measure = React.useCallback((el: HTMLDivElement) => {
    const next = measureLayout(el)
    setLayout((prev) => (sameLayout(prev, next) ? prev : next))
  }, [])

  const attach = React.useCallback((el: HTMLDivElement | null) => {
    scrollerRef.current = el
    if (!el) return undefined
    measure(el)
    let frame = 0
    const schedule = (): void => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => { measure(el) })
    }
    const observer = new ResizeObserver(schedule)
    observer.observe(el)
    for (const child of el.children) observer.observe(child)
    window.addEventListener('scroll', schedule, { passive: true, capture: true })
    window.addEventListener('resize', schedule, { passive: true })
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      window.removeEventListener('scroll', schedule, { capture: true })
      window.removeEventListener('resize', schedule)
    }
  }, [measure])

  const page = (direction: -1 | 1): void => {
    const el = scrollerRef.current
    if (el) el.scrollBy({ left: direction * (el.clientWidth - layout.pins.start - layout.pins.end) * PAGE_FRACTION, behavior: 'smooth' })
  }

  const pinVars = {
    '--pin-start': `${String(layout.pins.start)}px`,
    '--pin-end': `${String(layout.pins.end)}px`,
    '--arrow-top': `${String(layout.arrowTop)}px`,
  } as React.CSSProperties

  return (
    <div
      className={cn('relative min-w-0', className)}
      // eslint-disable-next-line woodpecker/no-style-prop -- the pinned columns' widths and the gap between rows nearest the middle of the screen are measured at runtime
      style={pinVars}
    >
      <div
        ref={attach}
        onScroll={(e) => { measure(e.currentTarget) }}
        data-more-start={layout.more.start}
        data-more-end={layout.more.end}
        className={cn('group/side-scroll overflow-x-auto', FADE_CLASSES[fadeFor(layout.more)])}
      >
        {children}
      </div>
      {layout.more.start && <ScrollButton side="start" onClick={() => { page(-1) }} />}
      {layout.more.end && <ScrollButton side="end" onClick={() => { page(1) }} />}
    </div>
  )
}
