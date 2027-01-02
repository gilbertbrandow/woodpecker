import * as React from 'react'
import { Bar, BarChart, XAxis, YAxis } from 'recharts'
import type { SubsetStats } from '../../lib/api'
import { formatNumber } from '../../lib/utils'
import { noop } from '../../lib/noop'
import { ChartContainer, ChartTooltip, type ChartConfig } from '../ui/chart'
import { useChartsReady } from '../../hooks/useChartsReady'
import { Tooltip, TooltipContent, TooltipTrigger } from '../ui/tooltip'
import { TrainingItemTypeBadge } from '../TrainingItemTypeBadge'
import { StatGroup } from '../StatGroup'
import { SOURCE_SEGMENT_BG, SplitSlider, type SliderSegment } from './SplitSlider'
import { formatPercent } from '../../lib/format'

const CHART_CONFIG: ChartConfig = { count: { label: 'Puzzles', color: 'hsl(var(--chart-1))' } }
const TOP_RANKED = 10
const WIDE_GRID = 'grid grid-cols-1 gap-4 lg:grid-cols-2 2xl:grid-cols-3'

interface Ranked {
  key: string
  label: string
  description?: string
  count: number
}

function Card({
  title,
  description,
  className,
  children,
}: {
  title: string
  description: string
  className?: string
  children: React.ReactNode
}): React.ReactElement {
  return (
    <section className={`flex min-w-0 flex-col gap-4 rounded-lg border p-5 ${className ?? ''}`}>
      <header>
        <h3 className="text-sm font-semibold">{title}</h3>
        <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>
      </header>
      {children}
    </section>
  )
}

function KeyFigures({ figures }: { figures: [string, string, string?][] }): React.ReactElement {
  return <StatGroup stats={figures.map(([label, value, detail]) => ({ label, value, detail }))} />
}

const ROW_REM = 1
const ROW_GAP_REM = 0.5
const MORE_LINE_REM = 1.75

function listHeightRem(rows: number, withMore: boolean): number {
  return rows * ROW_REM + Math.max(rows - 1, 0) * ROW_GAP_REM + (withMore ? MORE_LINE_REM : 0)
}

function rowsThatFit(heightPx: number, remPx: number, reserveMore: boolean): number {
  const available = heightPx - (reserveMore ? MORE_LINE_REM * remPx : 0)
  return Math.floor((available + ROW_GAP_REM * remPx) / ((ROW_REM + ROW_GAP_REM) * remPx))
}

function RankedBars({ items, total, top, noun, exclusive }: { items: Ranked[]; total: number; top: number; noun: string; exclusive: boolean }): React.ReactElement {
  const [capacity, setCapacity] = React.useState(top)
  const measureRef = React.useCallback((el: HTMLDivElement | null) => {
    if (!el) return undefined
    const update = (): void => {
      const remPx = Number.parseFloat(getComputedStyle(document.documentElement).fontSize)
      const all = rowsThatFit(el.clientHeight, remPx, false)
      setCapacity(items.length <= all ? items.length : Math.max(top, rowsThatFit(el.clientHeight, remPx, true)))
    }
    update()
    const observer = new ResizeObserver(update)
    observer.observe(el)
    return () => { observer.disconnect() }
  }, [items.length, top])
  const shown = items.slice(0, capacity)
  const rest = items.slice(capacity)
  const restCount = rest.reduce((n, i) => n + i.count, 0)
  const max = Math.max(...shown.map((i) => i.count), 1)
  const minRows = Math.min(items.length, top)
  return (
    <div
      ref={measureRef}
      className="relative flex-1"
      // eslint-disable-next-line woodpecker/no-style-prop -- the card keeps room for the first rows; more rows fill any extra height
      style={{ minHeight: `${String(listHeightRem(minRows, items.length > top))}rem` }}
    >
      <div className="absolute inset-0 flex flex-col gap-3 overflow-hidden">
        <ul className="flex flex-col gap-2">
          {shown.map((item) => {
            const row = (
              <li className="grid h-4 grid-cols-[minmax(0,11rem)_1fr_4.5rem] items-center gap-3 text-xs">
                <span className="truncate text-foreground">{item.label}</span>
                <span className="h-2 rounded-full bg-muted">
                  <span
                    className="block h-2 rounded-full bg-[hsl(var(--chart-1))]"
                    // eslint-disable-next-line woodpecker/no-style-prop -- bar length comes from the data
                    style={{ width: `${(item.count / max) * 100}%` }}
                  />
                </span>
                <span className="text-right tabular-nums text-muted-foreground">
                  {item.count} <span className="opacity-60">· {formatPercent((item.count / total) * 100, 0)}</span>
                </span>
              </li>
            )
            if (item.description === undefined || item.description === '') return <div key={item.key}>{row}</div>
            return (
              <Tooltip key={item.key}>
                <TooltipTrigger asChild>{row}</TooltipTrigger>
                <TooltipContent className="max-w-xs">{item.description}</TooltipContent>
              </Tooltip>
            )
          })}
        </ul>
        {rest.length > 0 && (
          <p className="h-4 text-xs text-muted-foreground">
            +{rest.length} more {noun}{exclusive && ` covering ${String(restCount)} puzzles`}
          </p>
        )}
      </div>
    </div>
  )
}

function merge(lists: { name: string; displayName: string; description?: string; count: number }[][]): Ranked[] {
  const byKey = new Map<string, Ranked>()
  for (const list of lists) {
    for (const t of list) {
      const existing = byKey.get(t.name)
      if (existing) existing.count += t.count
      else byKey.set(t.name, { key: t.name, label: t.displayName || t.name, description: t.description, count: t.count })
    }
  }
  return [...byKey.values()].sort((a, b) => b.count - a.count)
}

function byFamily(openings: Ranked[]): Ranked[] {
  const families = new Map<string, Ranked & { variations: number }>()
  for (const o of openings) {
    const family = o.label.split(':')[0].trim()
    const existing = families.get(family)
    if (existing) {
      existing.count += o.count
      existing.variations += 1
    } else {
      families.set(family, { key: family, label: family, count: o.count, variations: 1 })
    }
  }
  return [...families.values()]
    .map((f) => ({ ...f, description: f.variations > 1 ? `${f.variations} variations` : undefined }))
    .sort((a, b) => b.count - a.count)
}

function Histogram({ data, xKey, tooltipLabel }: {
  data: { count: number }[]
  xKey: string
  tooltipLabel: (d: Record<string, unknown>) => string
}): React.ReactElement {
  return (
    <ChartContainer config={CHART_CONFIG} className="aspect-auto min-h-52 w-full min-w-0 flex-1">
      <BarChart data={data} margin={{ top: 4, right: 0, left: 0, bottom: 0 }} barCategoryGap={2}>
        <XAxis dataKey={xKey} tickLine={false} axisLine={false} interval="preserveStartEnd" tick={{ fontSize: 10 }} minTickGap={24} />
        <YAxis hide />
        <ChartTooltip
          cursor={{ fill: 'hsl(var(--muted) / 0.5)', stroke: 'none' }}
          content={({ active, payload }) => {
            if (!active || payload.length === 0) return null
            const d = payload[0].payload as Record<string, unknown> & { count: number }
            return (
              <div className="rounded border bg-background px-3 py-2 text-xs shadow-md">
                <p className="font-medium text-foreground">{tooltipLabel(d)}</p>
                <p className="tabular-nums text-muted-foreground">{d.count} puzzles</p>
              </div>
            )
          }}
        />
        <Bar dataKey="count" fill="var(--color-count)" radius={[4, 4, 0, 0]} maxBarSize={56} isAnimationActive={false} />
      </BarChart>
    </ChartContainer>
  )
}

const SOURCE_META = {
  LICHESS_TACTIC: { title: 'Lichess tactics' },
  SCRAPED_POSITIONAL: { title: 'Positional puzzles' },
  DECOY: { title: 'Decoys' },
} as const

type SourceKey = keyof typeof SOURCE_META
const SOURCE_ORDER: SourceKey[] = ['LICHESS_TACTIC', 'SCRAPED_POSITIONAL', 'DECOY']

function pct(n: number, total: number): string {
  return formatPercent((n / Math.max(total, 1)) * 100, 0)
}

function wholePercentages(counts: number[]): number[] {
  const total = counts.reduce((a, b) => a + b, 0)
  if (total === 0) return counts.map(() => 0)
  const exact = counts.map((c) => (c / total) * 100)
  const floors = exact.map(Math.floor)
  const order = exact.map((e, i) => ({ i, rest: e - Math.floor(e) })).sort((a, b) => b.rest - a.rest)
  let missing = 100 - floors.reduce((a, b) => a + b, 0)
  for (const { i } of order) {
    if (missing <= 0) break
    floors[i] += 1
    missing -= 1
  }
  return floors
}

function Composition({ parts }: { parts: { key: SourceKey; count: number }[] }): React.ReactElement {
  const percentages = wholePercentages(parts.map((p) => p.count))
  const segments: SliderSegment[] = parts.map((p, i) => ({
    key: p.key,
    percentage: percentages[i],
    bgClass: SOURCE_SEGMENT_BG[p.key],
    label: (
      <span className="flex items-center gap-1.5">
        <TrainingItemTypeBadge source={p.key} />
        <span className="hidden text-xs tabular-nums text-muted-foreground sm:inline">{p.count}</span>
      </span>
    ),
  }))
  return <SplitSlider segments={segments} onChange={noop} disabled />
}

function SourceSection({
  source,
  count,
  total,
  mixed,
  children,
}: {
  source: SourceKey
  count: number
  total: number
  mixed: boolean
  children: React.ReactNode
}): React.ReactElement {
  return (
    <section className="flex flex-col gap-4">
      <header className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <TrainingItemTypeBadge source={source} />
        <h3 className="text-sm font-semibold">{SOURCE_META[source].title}</h3>
        {mixed && (
          <span className="text-xs tabular-nums text-muted-foreground">
            {count} puzzles · {pct(count, total)} of the subset
          </span>
        )}
      </header>
      {children}
    </section>
  )
}

function OpeningsCard({ openings, count, fromGame, className }: {
  openings: { name: string; displayName: string; count: number }[]
  count: number
  fromGame: boolean
  className?: string
}): React.ReactElement | null {
  const grouped = byFamily(merge([openings]))
  if (grouped.length === 0) return null
  const known = grouped.reduce((n, o) => n + o.count, 0)
  const description = fromGame
    ? `The opening of the game each puzzle is from`
    : `${String(known)} of ${String(count)} start by move 20, in a named opening`
  return (
    <Card title="Openings" description={description} className={className}>
      <RankedBars items={grouped} total={count} top={TOP_RANKED} noun="openings" exclusive />
    </Card>
  )
}

function ThemesCard({ themes, count, className }: {
  themes: { name: string; displayName: string; description?: string; count: number }[]
  count: number
  className?: string
}): React.ReactElement | null {
  const ranked = merge([themes])
  if (ranked.length === 0) return null
  return (
    <Card title="Themes" description="Most common motifs. A puzzle can have several." className={className}>
      <RankedBars items={ranked} total={count} top={TOP_RANKED} noun="themes" exclusive={false} />
    </Card>
  )
}

function formatOptional(value: number | null): string {
  return value === null ? '—' : formatNumber(value)
}

function ratingSpan(buckets: { min: number; max: number; count: number }[]): string | undefined {
  const first = buckets.find((b) => b.count > 0)
  const last = [...buckets].reverse().find((b) => b.count > 0)
  if (first === undefined || last === undefined) return undefined
  return `${String(first.min)}–${String(last.max)}`
}

export function SubsetProfile({ stats }: { stats: SubsetStats }): React.ReactElement {
  const chartsReady = useChartsReady()
  const lt = stats.sources.LICHESS_TACTIC
  const sp = stats.sources.SCRAPED_POSITIONAL
  const dc = stats.sources.DECOY
  const total = stats.totalActive

  const parts = SOURCE_ORDER
    .map((key) => ({ key, count: stats.sources[key]?.count ?? 0 }))
    .filter((p) => p.count > 0)
  const mixed = parts.length > 1

  const typicalLevel = sp !== undefined && sp.difficultyDistribution.length > 0
    ? sp.difficultyDistribution.reduce((a, b) => (b.count > a.count ? b : a)).label
    : '—'

  return (
    <div className="flex flex-col gap-10">
      {mixed && <Composition parts={parts} />}

      {lt !== undefined && lt.count > 0 && (
        <SourceSection source="LICHESS_TACTIC" count={lt.count} total={total} mixed={mixed}>
          <KeyFigures
            figures={[
              ['Puzzles', String(lt.count)],
              ['Avg rating', String(lt.avgRating), ratingSpan(lt.ratingBuckets)],
              ['Avg popularity', formatNumber(lt.avgPopularity), 'Lichess upvote score'],
              ['Avg plays', formatNumber(Math.round(lt.avgNbPlays)), 'Times solved on Lichess'],
            ]}
          />
          <div className={WIDE_GRID}>
            {chartsReady && (
              <Card title="Rating" description="Puzzles by Lichess rating" className="lg:col-span-2 2xl:col-span-1">
                <Histogram data={lt.ratingBuckets} xKey="min" tooltipLabel={(d) => `${String(d.min)}–${String(Number(d.max) - 1)}`} />
              </Card>
            )}
            <ThemesCard themes={lt.themes} count={lt.count} />
            <OpeningsCard openings={lt.openings} count={lt.count} fromGame={false} />
          </div>
        </SourceSection>
      )}

      {sp !== undefined && sp.count > 0 && (
        <SourceSection source="SCRAPED_POSITIONAL" count={sp.count} total={total} mixed={mixed}>
          <KeyFigures
            figures={[
              ['Puzzles', String(sp.count)],
              ['Most common level', typicalLevel],
              ['Themes', String(sp.themes.length), 'Distinct strategic motifs'],
              ['Openings', String(byFamily(merge([sp.openings])).length), 'Distinct opening families'],
            ]}
          />
          <div className={WIDE_GRID}>
            {chartsReady && sp.difficultyDistribution.length > 0 && (
              <Card title="Difficulty" description="Puzzles by difficulty level">
                <Histogram data={sp.difficultyDistribution} xKey="label" tooltipLabel={(d) => String(d.label)} />
              </Card>
            )}
            <ThemesCard themes={sp.themes} count={sp.count} />
            <OpeningsCard openings={sp.openings} count={sp.count} fromGame={false} className="lg:col-span-2 2xl:col-span-1" />
          </div>
        </SourceSection>
      )}

      {dc !== undefined && dc.count > 0 && (
        <SourceSection source="DECOY" count={dc.count} total={total} mixed={mixed}>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
            <StatGroup
              className="self-start grid-cols-1 sm:grid-cols-2 lg:grid-cols-1"
              stats={[
                { label: 'Puzzles', value: dc.count, detail: 'Quiet positions with several equal moves' },
                { label: 'Avg good moves', value: formatOptional(dc.avgAcceptedMoves), detail: 'Moves that keep the balance' },
                { label: 'Avg move number', value: formatOptional(dc.avgMoveNumber), detail: 'How far into the game' },
                { label: 'Avg player rating', value: dc.avgPlayerRating === null ? '—' : String(dc.avgPlayerRating), detail: 'Players in the source games' },
              ]}
            />
            <OpeningsCard openings={dc.openings} count={dc.count} fromGame />
          </div>
        </SourceSection>
      )}
    </div>
  )
}
