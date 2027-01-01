import type * as React from 'react'
import { useMemo } from 'react'
import { ComposedChart, Bar, Line, XAxis, YAxis, CartesianGrid } from 'recharts'
import type { DashboardRunAccuracy } from '../../lib/api'
import { ChartContainer, ChartTooltip, type ChartConfig } from '../ui/chart'
import { runName } from '../../lib/progressCopy'
import { formatPercent } from '../../lib/format'

const ACCURACY_CONFIG: ChartConfig = {
  value: { label: 'Accuracy %', color: 'hsl(var(--chart-1))' },
  trend: { label: 'Trend', color: 'hsl(var(--chart-2))' },
}

interface AccuracyPoint { label: string; value: number; trend: number | null; completed: boolean; inProgress: boolean }

function buildAccuracyPoints(runsAccuracy: DashboardRunAccuracy[]): AccuracyPoint[] {
  return runsAccuracy.map((r) => {
    const label = runName(r.runIndex)
    if (r.accuracyPct === null) return { label, value: 0, trend: null, completed: false, inProgress: false }
    if (r.inProgress) return { label, value: r.accuracyPct, trend: null, completed: false, inProgress: true }
    return { label, value: r.accuracyPct, trend: r.accuracyPct, completed: true, inProgress: false }
  })
}

export function AccuracyChart({ runsAccuracy }: { runsAccuracy: DashboardRunAccuracy[] }): React.ReactElement {
  const points = useMemo(() => buildAccuracyPoints(runsAccuracy), [runsAccuracy])
  const completedCount = points.filter((p) => p.completed).length

  return (
    <div className="flex-1 min-h-0 min-h-48 mt-4 rounded-md border p-4 flex flex-col">
      <div className="mb-4">
        <p className="text-sm font-semibold">Accuracy per run</p>
        <p className="mt-1 text-xs text-muted-foreground">% solved on first attempt</p>
      </div>
      <ChartContainer config={ACCURACY_CONFIG} className="flex-1 min-h-0 min-w-0 w-full">
        <ComposedChart data={points} margin={{ top: 4, right: 4, left: 0, bottom: 0 }} barCategoryGap="30%">
          <CartesianGrid vertical={false} stroke="hsl(var(--border))" strokeOpacity={1} />
          <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fontSize: 10 }} />
          <YAxis hide domain={[0, 100]} />
          <ChartTooltip
            content={({ active, payload }) => {
              const point = payload.at(0)?.payload as AccuracyPoint | undefined
              if (!active || point === undefined) return null
              if (!point.completed && !point.inProgress) return null
              return (
                <div className="rounded-md border bg-background px-3 py-2 text-xs shadow-md">
                  <p className="font-medium">{point.label}{point.inProgress ? ' (in progress)' : ''}</p>
                  <p className="text-muted-foreground">{formatPercent(point.value)}</p>
                </div>
              )
            }}
          />
          <Bar
            dataKey="value"
            isAnimationActive={false}
            shape={(props: unknown) => {
              const { x, y, width, height, inProgress } = props as { x: number; y: number; width: number; height: number; inProgress: boolean }
              return <rect x={x} y={y} width={width} height={Math.max(0, height)} fill="var(--color-value)" fillOpacity={inProgress ? 0.45 : 1} rx={2} ry={2} />
            }}
          />
          {completedCount >= 2 && (
            <Line
              dataKey="trend"
              stroke="var(--color-trend)"
              strokeWidth={2}
              dot={false}
              connectNulls={false}
              isAnimationActive={false}
            />
          )}
        </ComposedChart>
      </ChartContainer>
    </div>
  )
}
