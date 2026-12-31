import type * as React from 'react'
import { Tooltip, TooltipContent, TooltipTrigger } from '../../components/ui/tooltip'
import { StatGroup, type StatItem } from '../../components/StatGroup'
import { DeltaBadge } from './DeltaBadge'
import { formatSolveTimeMs } from '../../lib/utils'
import type { RunTrainingItemOverview } from '../../lib/api'

interface OverviewStatsSectionProps {
  accuracy: RunTrainingItemOverview['stats']['accuracy']
  averageSolveTime: RunTrainingItemOverview['stats']['averageSolveTime']
}

export function averageStats({ accuracy, averageSolveTime }: OverviewStatsSectionProps): StatItem[] {
  return [
    {
      label: 'Accuracy (%)',
      value: (
        <span className="flex items-baseline gap-2">
          <Tooltip>
            <TooltipTrigger asChild>
              <span className="cursor-default">
                {accuracy.valuePct !== null ? accuracy.valuePct.toFixed(2) : '—'}
              </span>
            </TooltipTrigger>
            <TooltipContent>
              {accuracy.resolvedCount > 0
                ? `${accuracy.solvedCount} of ${accuracy.resolvedCount} resolved`
                : null}
            </TooltipContent>
          </Tooltip>
          <DeltaBadge delta={accuracy.deltaPct} goodWhenPositive format={(n) => n.toFixed(2)} />
        </span>
      ),
    },
    {
      label: 'Solve time (mm:ss)',
      value: (
        <span className="flex items-baseline gap-2">
          <Tooltip>
            <TooltipTrigger asChild>
              <span className="cursor-default">
                {averageSolveTime.valueMs !== null ? formatSolveTimeMs(averageSolveTime.valueMs) : '—'}
              </span>
            </TooltipTrigger>
            <TooltipContent>
              {averageSolveTime.timeCount > 0
                ? `across ${averageSolveTime.timeCount} solved puzzle${averageSolveTime.timeCount !== 1 ? 's' : ''}`
                : null}
            </TooltipContent>
          </Tooltip>
          <Tooltip>
            <TooltipTrigger asChild>
              <span>
                <DeltaBadge delta={averageSolveTime.deltaMs} goodWhenPositive={false} format={formatSolveTimeMs} />
              </span>
            </TooltipTrigger>
            <TooltipContent>Solve time compared to your average for this run</TooltipContent>
          </Tooltip>
        </span>
      ),
    },
  ]
}

export function OverviewStatsSection(props: OverviewStatsSectionProps): React.ReactElement {
  return (
    <div className="flex flex-col gap-2">
      <span className="text-sm font-medium">Averages</span>
      <StatGroup stats={averageStats(props)} />
    </div>
  )
}
