import type * as React from 'react'
import { useRef, useEffect, useCallback } from 'react'
import { cn } from '../../lib/utils'
import { rendersContent } from '../../lib/reactNode'
import type { TrainingItemSource } from '../../lib/api'
import { formatPercent } from '../../lib/format'

export const SOURCE_SEGMENT_BG: Record<TrainingItemSource, string> = {
  LICHESS_TACTIC: 'bg-cyan-50 dark:bg-cyan-950/30',
  SCRAPED_POSITIONAL: 'bg-indigo-50 dark:bg-indigo-950/30',
  DECOY: 'bg-amber-50 dark:bg-amber-950/30',
}

export interface SliderSegment {
  key: string
  percentage: number
  bgClass: string
  label?: React.ReactNode
}

interface SplitSliderProps {
  segments: SliderSegment[]
  onChange: (segments: SliderSegment[]) => void
  disabled?: boolean
  className?: string
}

const MIN_LABEL_PCT = 14

const KEY_STEPS: Partial<Record<string, number>> = {
  ArrowLeft: -1,
  ArrowDown: -1,
  ArrowRight: 1,
  ArrowUp: 1,
  PageDown: -10,
  PageUp: 10,
}

function moveHandle(segments: SliderSegment[], handleIdx: number, targetPct: number): SliderSegment[] {
  let cumBefore = 0
  for (let i = 0; i < handleIdx; i++) cumBefore += segments[i].percentage
  const cumAfter = cumBefore + segments[handleIdx].percentage + segments[handleIdx + 1].percentage
  const clamped = Math.round(Math.max(cumBefore + 1, Math.min(cumAfter - 1, targetPct)))
  return segments.map((s, i) => {
    if (i === handleIdx) return { ...s, percentage: clamped - cumBefore }
    if (i === handleIdx + 1) return { ...s, percentage: cumAfter - clamped }
    return s
  })
}

export function SplitSlider({
  segments,
  onChange,
  disabled = false,
  className,
}: SplitSliderProps): React.ReactElement {
  const containerRef = useRef<HTMLDivElement>(null)
  const draggingHandleRef = useRef<number | null>(null)
  const onChangeRef = useRef(onChange)
  const segmentsRef = useRef(segments)

  useEffect(() => { onChangeRef.current = onChange })
  useEffect(() => { segmentsRef.current = segments })

  const pctFromClient = useCallback((clientX: number): number => {
    const rect = containerRef.current?.getBoundingClientRect()
    if (!rect) return 50
    return ((clientX - rect.left) / rect.width) * 100
  }, [])

  const applyDrag = useCallback((clientX: number): void => {
    const handleIdx = draggingHandleRef.current
    if (handleIdx === null) return
    onChangeRef.current(moveHandle(segmentsRef.current, handleIdx, pctFromClient(clientX)))
  }, [pctFromClient])

  useEffect(() => {
    const onMove = (e: MouseEvent): void => { applyDrag(e.clientX) }
    const onUp = (): void => { draggingHandleRef.current = null }
    document.addEventListener('mousemove', onMove)
    document.addEventListener('mouseup', onUp)
    return () => {
      document.removeEventListener('mousemove', onMove)
      document.removeEventListener('mouseup', onUp)
    }
  }, [applyDrag])

  useEffect(() => {
    const onMove = (e: TouchEvent): void => {
      const touch = e.touches.item(0)
      if (touch) applyDrag(touch.clientX)
    }
    const onEnd = (): void => { draggingHandleRef.current = null }
    document.addEventListener('touchmove', onMove, { passive: true })
    document.addEventListener('touchend', onEnd)
    return () => {
      document.removeEventListener('touchmove', onMove)
      document.removeEventListener('touchend', onEnd)
    }
  }, [applyDrag])

  const startDrag = (clientX: number): void => {
    if (disabled || segments.length <= 1) return
    const clickPct = pctFromClient(clientX)
    let cum = 0
    let nearestIdx = 0
    let minDist = Infinity
    for (let i = 0; i < segments.length - 1; i++) {
      cum += segments[i].percentage
      const dist = Math.abs(cum - clickPct)
      if (dist < minDist) {
        minDist = dist
        nearestIdx = i
      }
    }
    draggingHandleRef.current = nearestIdx
    applyDrag(clientX)
  }

  const handlePositions: number[] = []
  {
    let cum = 0
    for (let i = 0; i < segments.length - 1; i++) {
      cum += segments[i].percentage
      handlePositions.push(cum)
    }
  }

  const isDraggable = !disabled && segments.length > 1

  const handleKeyDown = (e: React.KeyboardEvent, handleIdx: number, pos: number): void => {
    if (!isDraggable) return
    const step = KEY_STEPS[e.key]
    if (step === undefined) return
    e.preventDefault()
    onChange(moveHandle(segments, handleIdx, pos + step))
  }

  return (
    // eslint-disable-next-line jsx-a11y-x/no-static-element-interactions -- pointer drag surface; each handle below is a keyboard-operable slider
    <div
      ref={containerRef}
      className={cn(
        'relative h-12 overflow-hidden rounded-lg select-none flex border border-border',
        isDraggable ? 'cursor-ew-resize' : 'cursor-default',
        className,
      )}
      onMouseDown={(e) => { e.preventDefault(); startDrag(e.clientX) }}
      onTouchStart={(e) => { const t = e.touches.item(0); if (t) startDrag(t.clientX) }}
    >
      {segments.map((seg, i) => (
        <div
          key={seg.key}
          className={cn(
            'relative flex items-center justify-center overflow-hidden',
            seg.bgClass,
            i > 0 && 'border-l border-border/40',
          )}
          // eslint-disable-next-line woodpecker/no-style-prop -- segment width follows the user's drag
          style={{ width: `${seg.percentage}%` }}
        >
          {seg.percentage >= MIN_LABEL_PCT && rendersContent(seg.label) && (
            <div className="pointer-events-none">
              {seg.label}
            </div>
          )}
          {seg.percentage > 0 && (
            <span className="absolute bottom-0.5 left-1.5 text-[9px] font-semibold tabular-nums text-foreground/60 dark:text-white dark:drop-shadow-[0_1px_1px_rgba(0,0,0,0.35)]">
              {formatPercent(seg.percentage, 0)}
            </span>
          )}
        </div>
      ))}

      {handlePositions.map((pos, i) => (
        <div
          key={`${segments[i].key}|${segments[i + 1].key}`}
          role="slider"
          tabIndex={isDraggable ? 0 : -1}
          aria-label={`Split between ${segments[i].key} and ${segments[i + 1].key}`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={pos}
          aria-disabled={!isDraggable}
          onKeyDown={(e) => { handleKeyDown(e, i, pos) }}
          className="group pointer-events-none absolute top-0 bottom-0 z-10 flex w-3 -translate-x-1/2 items-center justify-center focus-visible:outline-none"
          // eslint-disable-next-line woodpecker/no-style-prop -- handle position follows the user's drag
          style={{ left: `${pos}%` }}
        >
          <div className="h-full w-px bg-border/60" />
          {isDraggable && <div className="absolute top-1/2 -translate-y-1/2 flex h-5 w-5 items-center justify-center rounded-full bg-background shadow border border-border/40 group-focus-visible:ring-2 group-focus-visible:ring-ring">
            <div className="flex gap-0.5">
              <div className="h-2.5 w-px rounded-full bg-muted-foreground/40" />
              <div className="h-2.5 w-px rounded-full bg-muted-foreground/40" />
            </div>
          </div>}
        </div>
      ))}
    </div>
  )
}
