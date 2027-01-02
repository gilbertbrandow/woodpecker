import { cn } from '../lib/utils'
import * as React from 'react'
import {
  ComposedChart,
  Area,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
} from 'recharts'
import type { TrainingProgressData, TrainingProgressPoint } from '../lib/api'
import { ChartContainer, ChartTooltip, type ChartConfig } from './ui/chart'
import { buildCalendarTicks } from '../lib/chartUtils'
import { RESOLVED_AGAINST_SCHEDULE } from '../lib/progressCopy'

const PROGRESS_CONFIG: ChartConfig = {
  actual: { label: 'Actual', color: 'hsl(var(--chart-1))' },
  updatedExpected: { label: 'Updated target', color: 'hsl(var(--chart-1))' },
  originalExpected: { label: 'Original target', color: 'hsl(var(--muted-foreground))' },
}

interface TrainingProgressCardProps {
  progress: TrainingProgressData
  grow?: boolean
  bordered?: boolean
}

export function TrainingProgressCard({
  progress,
  grow = false,
  bordered = true,
}: TrainingProgressCardProps): React.ReactElement {
  const { points, totalExpectedPuzzles } = progress

  const [renderedAt] = React.useState(() => Date.now())
  const startMs = points.at(0)?.timeMs ?? renderedAt
  const endMs = points.at(-1)?.timeMs ?? renderedAt
  const calendarTicks = React.useMemo(() => buildCalendarTicks(startMs, endMs), [startMs, endMs])
  const tickLabelMap = React.useMemo(
    () => new Map(calendarTicks.map((t) => [t.timeMs, t.shortLabel])),
    [calendarTicks],
  )

  const showUpdated = React.useMemo(
    () => points.some((p) => p.updatedExpected !== p.originalExpected),
    [points],
  )

  return (
    <div className={cn('p-4', bordered && 'rounded-md border', grow && 'flex min-h-72 flex-1 flex-col')}>
      <div className="mb-4">
        <p className="text-sm font-semibold">Training progress</p>
        <p className="mt-1 text-xs text-muted-foreground">
          {RESOLVED_AGAINST_SCHEDULE}
        </p>
      </div>
      <ChartContainer config={PROGRESS_CONFIG} className={grow ? 'flex-1 min-h-0 min-w-0 w-full' : 'h-64 min-w-0 w-full'}>
        <ComposedChart data={points} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id="trainingActualGradient" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="var(--color-actual)" stopOpacity={0.8} />
              <stop offset="95%" stopColor="var(--color-actual)" stopOpacity={0.1} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke="hsl(var(--border))" strokeOpacity={1} />
          <XAxis
            dataKey="timeMs"
            type="number"
            scale="linear"
            domain={[startMs, endMs]}
            ticks={calendarTicks.map((t) => t.timeMs)}
            tickLine={false}
            axisLine={false}
            tick={{ fontSize: 10 }}
            tickFormatter={(v: number) => tickLabelMap.get(v) ?? ''}
          />
          <YAxis hide domain={[0, totalExpectedPuzzles]} />
          <ChartTooltip
            content={({ active, payload }) => {
              if (!active || payload.length === 0) return null
              const point = payload[0].payload as TrainingProgressPoint
              return (
                <div className="rounded-md border bg-background px-3 py-2 text-xs shadow-md">
                  <p className="font-medium">{new Date(point.timeMs).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</p>
                  {point.actual !== null && (
                    <p className="text-muted-foreground">Actual: {Math.round(point.actual)}</p>
                  )}
                  {showUpdated && point.updatedExpected !== null && (
                    <p className="text-muted-foreground">
                      Updated target: {Math.round(point.updatedExpected)}
                    </p>
                  )}
                  {point.originalExpected !== null && (
                    <p className="text-muted-foreground">
                      Original target: {Math.round(point.originalExpected)}
                    </p>
                  )}
                </div>
              )
            }}
          />
          <Line
            type="monotone"
            dataKey="originalExpected"
            stroke="var(--color-originalExpected)"
            strokeWidth={1.5}
            strokeDasharray="4 4"
            dot={false}
            connectNulls
            isAnimationActive={false}
          />
          <Area
            type="monotone"
            dataKey="actual"
            stroke="var(--color-actual)"
            strokeWidth={2}
            fill="url(#trainingActualGradient)"
            fillOpacity={1}
            dot={false}
            connectNulls={false}
            isAnimationActive={false}
          />
          {showUpdated && (
            <Line
              type="monotone"
              dataKey="updatedExpected"
              stroke="var(--color-updatedExpected)"
              strokeWidth={1.5}
              strokeDasharray="4 4"
              dot={false}
              isAnimationActive={false}
            />
          )}
        </ComposedChart>
      </ChartContainer>
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
        {showUpdated && (
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-0.5 w-4 border-t-2 border-dashed border-[hsl(var(--chart-1))]" />
            Updated target
          </span>
        )}
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-0.5 w-4 border-t-2 border-dashed border-[hsl(var(--muted-foreground))]" />
          {showUpdated ? 'Original target' : 'Target'}
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-0.5 w-4 border-t-2 border-[hsl(var(--chart-1))]" />
          Actual
        </span>
      </div>
    </div>
  )
}
