import * as React from 'react'
import * as RechartsPrimitive from 'recharts'
import { cn } from '../../lib/utils'

export type ChartConfig = Record<
  string,
  { label?: React.ReactNode; color?: string }
>

interface ChartContextProps { config: ChartConfig }
const ChartContext = React.createContext<ChartContextProps | null>(null)

export function useChart(): ChartContextProps {
  const ctx = React.useContext(ChartContext)
  if (!ctx) throw new Error('useChart must be used within ChartContainer')
  return ctx
}

export const ChartContainer = React.forwardRef<
  HTMLDivElement,
  React.ComponentProps<'div'> & {
    config: ChartConfig
    children: React.ComponentProps<typeof RechartsPrimitive.ResponsiveContainer>['children']
  }
>(({ id, className, children, config, ...props }, ref) => {
  const uid = React.useId()
  const chartId = `chart-${id ?? uid.replace(/:/g, '')}`

  const contextValue = React.useMemo(() => ({ config }), [config])
  const innerRef = React.useRef<HTMLDivElement>(null)
  const [hasSize, setHasSize] = React.useState(false)

  const mergedRef = React.useCallback(
    (el: HTMLDivElement | null) => {
      innerRef.current = el
      if (typeof ref === 'function') ref(el)
      else if (ref !== null)
        (ref).current = el
    },
    [ref],
  )

  React.useEffect(() => {
    const el = innerRef.current
    if (!el) return
    const check = () => { setHasSize(el.offsetWidth > 0 && el.offsetHeight > 0); }
    check()
    const observer = new ResizeObserver(check)
    observer.observe(el)
    return () => { observer.disconnect(); }
  }, [])

  const cssVars = Object.entries(config)
    .filter(([, v]) => v.color)
    .map(([k, v]) => `[data-chart=${chartId}]{--color-${k}:${v.color}}`)
    .join('')

  return (
    <ChartContext.Provider value={contextValue}>
      <div
        data-chart={chartId}
        ref={mergedRef}
        className={cn(
          'flex justify-center text-xs [&_.recharts-cartesian-axis-tick_text]:fill-muted-foreground [&_.recharts-cartesian-grid_line]:stroke-border/50 [&_.recharts-rectangle.recharts-tooltip-cursor]:fill-muted [&_.recharts-sector]:outline-none [&_.recharts-surface]:outline-none',
          className,
        )}
        {...props}
      >
        {cssVars && <style dangerouslySetInnerHTML={{ __html: cssVars }} />}
        {hasSize && (
          <RechartsPrimitive.ResponsiveContainer width="100%" height="100%" minWidth={0}>
            {children}
          </RechartsPrimitive.ResponsiveContainer>
        )}
      </div>
    </ChartContext.Provider>
  )
})
ChartContainer.displayName = 'ChartContainer'

export const ChartTooltip = RechartsPrimitive.Tooltip

function displayText(value: unknown): string {
  if (typeof value === 'string') return value
  if (typeof value === 'number' || typeof value === 'bigint' || typeof value === 'boolean') return String(value)
  return ''
}

interface TooltipPayloadItem {
  dataKey?: string | number | ((obj: unknown) => unknown)
  color?: string
  value?: unknown
  payload?: unknown
}

export interface ChartTooltipContentProps {
  active?: boolean
  payload?: readonly TooltipPayloadItem[]
  label?: unknown
  className?: string
  labelFormatter?: (label: string, payload: readonly TooltipPayloadItem[]) => React.ReactNode
  formatter?: (value: unknown, name: string, item: TooltipPayloadItem) => React.ReactNode
  hideLabel?: boolean
}

export const ChartTooltipContent = React.forwardRef<HTMLDivElement, ChartTooltipContentProps>(
  ({ active, payload, label, labelFormatter, formatter, hideLabel = false, className }, ref) => {
    const { config } = useChart()

    if (!active || payload === undefined || payload.length === 0) return null

    return (
      <div
        ref={ref}
        className={cn('rounded border bg-background px-3 py-2 text-xs shadow-md', className)}
      >
        {!hideLabel && (
          <p className="mb-1 font-medium text-foreground">
            {labelFormatter ? labelFormatter(displayText(label), payload) : displayText(label)}
          </p>
        )}
        <div className="flex flex-col gap-0.5">
          {payload.map((item, i) => {
            const key = typeof item.dataKey === 'string' ? item.dataKey : ''
            const cfg = Object.hasOwn(config, key) ? config[key] : undefined
            const value = item.value
            const color = item.color ?? cfg?.color ?? `hsl(var(--chart-${i + 1}))`
            return (
              // eslint-disable-next-line react/no-array-index-key -- tooltip rows are rebuilt from the hovered payload and hold no state
              <div key={i} className="flex items-center gap-1.5">
                {/* eslint-disable-next-line react/forbid-dom-props -- series color comes from chart config and may be a CSS variable */}
                <span className="h-2 w-2 shrink-0 rounded-sm" style={{ background: color }} />
                <span className="text-muted-foreground">{cfg?.label ?? key}</span>
                <span className="ml-auto pl-4 font-medium tabular-nums text-foreground">
                  {formatter ? formatter(value, key, item) : displayText(value)}
                </span>
              </div>
            )
          })}
        </div>
      </div>
    )
  },
)
ChartTooltipContent.displayName = 'ChartTooltipContent'
