import type * as React from 'react'
import type { UserRef } from '../../lib/api'
import { cn, formatDate, formatNumber } from '../../lib/utils'
import { ConceptIcon, type Concept } from '../ConceptIcon'
import { StatusBadge, type StatusValue } from '../StatusBadge'
import { UserAvatar } from '../UserAvatar'
import { SideScroll } from '../ui/side-scroll'

export interface EntityBasic {
  label: string
  value: React.ReactNode
  concept?: Concept
  owner?: UserRef
  detail?: React.ReactNode
  link?: (children: React.ReactNode, className: string) => React.ReactElement
}

export type DatedVerb = 'Created' | 'Locked' | 'Started' | 'Completed' | 'Aborted'

export interface EntityIdentity {
  concept: Concept
  title: string
  status: StatusValue | null
  creator: UserRef
  dated: { verb: DatedVerb; iso: string } | null
  puzzles?: { held: number; target: number }
  basics: EntityBasic[]
}

function factClass(first: boolean): string {
  return cn('shrink-0', first ? 'sm:border-l sm:pl-2.5' : 'border-l pl-2.5')
}

function PuzzlesFact({ held, target, first }: { held: number; target: number; first: boolean }): React.ReactElement {
  return (
    <span className={cn(factClass(first), 'tabular-nums')}>
      <span className="font-medium text-foreground">{formatNumber(held)}</span> / {formatNumber(target)} puzzles
    </span>
  )
}

function BasicValue({ basic }: { basic: EntityBasic }): React.ReactElement {
  const inner = (
    <>
      {basic.owner !== undefined && <UserAvatar user={basic.owner} className="h-4 w-4 shrink-0" />}
      {basic.owner === undefined && basic.concept !== undefined && <ConceptIcon concept={basic.concept} className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />}
      <span className="truncate">{basic.value}</span>
      {basic.detail !== undefined && <span className="shrink-0 font-normal tabular-nums text-muted-foreground">{basic.detail}</span>}
    </>
  )
  const className = 'flex min-w-0 items-center gap-1.5 whitespace-nowrap text-sm font-medium tabular-nums'
  if (basic.link === undefined) return <span className={className}>{inner}</span>
  return basic.link(inner, cn(className, 'underline-offset-2 hover:underline'))
}

function BasicsStrip({ basics }: { basics: EntityBasic[] }): React.ReactElement {
  return (
    <SideScroll className="max-w-full self-start" arrowSize="sm" scrollerClassName="[scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      <dl className="flex w-max rounded-lg border">
        {basics.map((b, i) => (
          <div key={b.label} className={cn('flex min-w-0 flex-col gap-1 px-4 py-2.5', i > 0 && 'border-l')}>
            <dt className="text-xs uppercase tracking-wide text-muted-foreground">{b.label}</dt>
            <dd className="min-w-0"><BasicValue basic={b} /></dd>
          </div>
        ))}
      </dl>
    </SideScroll>
  )
}

export function EntityHeader({ identity }: { identity: EntityIdentity }): React.ReactElement {
  const { concept, title, status, creator, dated, puzzles, basics } = identity
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
        <ConceptIcon concept={concept} className="h-3.5 w-3.5" />
        <span className="uppercase tracking-wide">{concept}</span>
        {status !== null && <StatusBadge status={status} className="ml-1" />}
      </span>
      <h1 className="truncate text-2xl font-semibold">{title}</h1>
      <div className="mt-1 flex min-w-0 flex-col gap-1.5 text-sm text-muted-foreground sm:flex-row sm:items-center sm:gap-2.5">
        <span className="flex min-w-0 items-center gap-2.5">
          <UserAvatar user={creator} className="h-7 w-7" />
          <span className="truncate font-medium text-foreground">{creator.displayName}</span>
        </span>
        {(dated !== null || puzzles !== undefined) && (
          <span className="flex min-w-0 items-center gap-2.5">
            {dated !== null && <span className={factClass(true)}>{dated.verb} {formatDate(dated.iso)}</span>}
            {puzzles !== undefined && <PuzzlesFact held={puzzles.held} target={puzzles.target} first={dated === null} />}
          </span>
        )}
      </div>
      {basics.length > 0 && <div className="mt-3 flex flex-col"><BasicsStrip basics={basics} /></div>}
    </div>
  )
}
