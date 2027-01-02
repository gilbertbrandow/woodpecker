import type * as React from 'react'
import { useEffect, useRef, useState } from 'react'
import { Loader2, Lock, MoreHorizontal } from 'lucide-react'
import { Tabs as TabsPrimitive } from 'radix-ui'
import type { LucideIcon } from 'lucide-react'
import { cn } from '../../lib/utils'
import { toast } from '../../lib/toast'
import { SideScroll } from '../ui/side-scroll'
import { rendersContent } from '../../lib/reactNode'
import { Button, buttonVariants } from '../ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '../ui/dropdown-menu'
import { Tooltip, TooltipContent, TooltipTrigger } from '../ui/tooltip'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '../ui/alert-dialog'
import { EntityHeader, type EntityIdentity } from './EntityHeader'
import { CONFIRM_COPY, type ConfirmKind } from './entityConfirm'

export interface EntityTab<K extends string> {
  key: K
  label: React.ReactNode
  title: string
  description: React.ReactNode
  notice?: React.ReactNode
  content: React.ReactNode
}

interface ActionLook {
  label: string
  icon: LucideIcon
  pending?: boolean
  disabledReason?: string | null
}

interface Confirmed {
  confirm: ConfirmKind
  onConfirm: () => Promise<boolean>
}

export type EntityLink = (className: string, children: React.ReactNode) => React.ReactElement

export type EntityAction = ActionLook & ({ onSelect: () => void } | { link: EntityLink } | Confirmed)

export type OverflowAction = ActionLook & ({ onSelect: () => void } | Confirmed)

type ConfirmedAction = ActionLook & Confirmed

const PAGE = 'mx-auto w-full max-w-screen-2xl px-4'
const BAR_ACTION = 'h-7 shrink-0 gap-1.5 text-xs [&_svg]:h-3 [&_svg]:w-3'

function isDisabled(action: ActionLook): boolean {
  return action.pending === true || (action.disabledReason !== undefined && action.disabledReason !== null)
}

function ActionBody({ action }: { action: ActionLook }): React.ReactElement {
  return (
    <>
      {action.pending === true ? <Loader2 className="animate-spin" /> : <action.icon />}
      <span className="sr-only sm:not-sr-only">{action.label}</span>
    </>
  )
}

function PrimaryAction({ action, onConfirm }: { action: EntityAction; onConfirm: (a: ConfirmedAction) => void }): React.ReactElement {
  const disabled = isDisabled(action)
  const className = cn(buttonVariants({ size: 'sm' }), BAR_ACTION, disabled && 'cursor-not-allowed opacity-50 hover:bg-primary')
  if ('link' in action && !disabled) {
    return action.link(className, <ActionBody action={action} />)
  }
  const select = (): void => {
    if (disabled) return
    if ('confirm' in action) onConfirm(action)
    else if ('onSelect' in action) action.onSelect()
  }
  const button = (
    <Button size="sm" className={className} aria-disabled={disabled} onClick={select}>
      <ActionBody action={action} />
    </Button>
  )
  if (action.disabledReason === undefined || action.disabledReason === null) return button
  return (
    <Tooltip>
      <TooltipTrigger asChild>{button}</TooltipTrigger>
      <TooltipContent>{action.disabledReason}</TooltipContent>
    </Tooltip>
  )
}

function OverflowMenu({ items, onConfirm }: { items: OverflowAction[]; onConfirm: (a: ConfirmedAction) => void }): React.ReactElement | null {
  if (items.length === 0) return null
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button size="sm" variant="outline" className="h-7 w-7 shrink-0 p-0" aria-label="More actions">
          <MoreHorizontal className="h-4 w-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {items.map((o) => (
          <DropdownMenuItem
            key={o.label}
            onSelect={() => {
              if ('confirm' in o) onConfirm(o)
              else o.onSelect()
            }}
            disabled={isDisabled(o)}
            className={cn('confirm' in o && CONFIRM_COPY[o.confirm].destructive && 'text-destructive focus:text-destructive')}
          >
            <o.icon className="mr-2 h-3.5 w-3.5" />
            {o.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function ConfirmDialog({
  action,
  identity,
  onClose,
}: {
  action: ConfirmedAction | null
  identity: EntityIdentity
  onClose: () => void
}): React.ReactElement {
  const noun = identity.concept.toLowerCase()
  const copy = action === null ? null : CONFIRM_COPY[action.confirm]
  return (
    <AlertDialog open={action !== null} onOpenChange={(open) => { if (!open) onClose() }}>
      {action !== null && copy !== null && (
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{copy.title(noun)}</AlertDialogTitle>
            <AlertDialogDescription>{copy.description(noun, identity.title)}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className={cn(copy.destructive && 'bg-destructive text-destructive-foreground hover:bg-destructive/90')}
              onClick={() => {
                void action.onConfirm().then((done) => {
                  if (done) toast.success(copy.done(identity.concept))
                })
              }}
            >
              {copy.action}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      )}
    </AlertDialog>
  )
}

function TabList<K extends string>({ tabs, active, className }: { tabs: EntityTab<K>[]; active: K; className?: string }): React.ReactElement {
  const listRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const scroller = listRef.current?.parentElement
    const trigger = listRef.current?.querySelector('[data-state="active"]')
    if (!scroller || !trigger) return
    const box = scroller.getBoundingClientRect()
    const tabBox = trigger.getBoundingClientRect()
    scroller.scrollBy({ left: tabBox.left + tabBox.width / 2 - (box.left + box.width / 2), behavior: 'smooth' })
  }, [active])
  return (
    <SideScroll className={className} arrowSize="sm" scrollerClassName="[scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      <TabsPrimitive.List ref={listRef} className="flex h-12 w-max items-stretch gap-5 sm:gap-6">
        {tabs.map((t) => (
          <TabsPrimitive.Trigger
            key={t.key}
            value={t.key}
            className="relative flex shrink-0 items-center gap-1.5 whitespace-nowrap text-sm text-muted-foreground transition-colors after:absolute after:inset-x-0 after:-bottom-px after:h-0.5 after:rounded-full after:bg-transparent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring data-[state=active]:text-foreground data-[state=active]:after:bg-foreground"
          >
            {t.label}
          </TabsPrimitive.Trigger>
        ))}
      </TabsPrimitive.List>
    </SideScroll>
  )
}

const FROSTED = 'border-b bg-background/70 backdrop-blur-md supports-[backdrop-filter]:bg-background/55'
const NO_OVERFLOW: OverflowAction[] = []

export function EntityPage<K extends string>({
  identity,
  tabs,
  tab,
  onTabChange,
  primary,
  overflow = NO_OVERFLOW,
}: {
  identity: EntityIdentity
  tabs: EntityTab<K>[]
  tab: K
  onTabChange: (key: K) => void
  primary: EntityAction | null
  overflow?: OverflowAction[]
}): React.ReactElement {
  const [confirming, setConfirming] = useState<ConfirmedAction | null>(null)

  return (
    <TabsPrimitive.Root
      value={tab}
      onValueChange={(v) => {
        const match = tabs.find((t) => t.key === v)
        if (match !== undefined) onTabChange(match.key)
      }}
      className="flex min-h-full flex-col"
    >
      <header className={cn(PAGE, 'pb-5 pt-8')}>
        <EntityHeader identity={identity} />
      </header>
      <div className={cn('sticky top-0 z-20 w-full', FROSTED)}>
        <div className={cn(PAGE, 'flex items-center gap-3 sm:gap-4')}>
          <TabList tabs={tabs} active={tab} className="min-w-0 flex-1" />
          <div className="flex shrink-0 items-center gap-2">
            {primary !== null && <PrimaryAction action={primary} onConfirm={setConfirming} />}
            <OverflowMenu items={overflow} onConfirm={setConfirming} />
          </div>
        </div>
      </div>
      <div className={cn(PAGE, 'flex flex-1 flex-col gap-6 pb-12 pt-8')}>
        {tabs.map((t) => (
          <TabsPrimitive.Content key={t.key} value={t.key} className="focus-visible:outline-none">
            <section className="flex flex-col gap-4">
              <header className="flex min-w-0 flex-col gap-1">
                <h2 className="text-base font-semibold">{t.title}</h2>
                {rendersContent(t.description) && <p className="text-sm text-muted-foreground">{t.description}</p>}
              </header>
              {t.notice}
              {t.content}
            </section>
          </TabsPrimitive.Content>
        ))}
      </div>
      <ConfirmDialog action={confirming} identity={identity} onClose={() => { setConfirming(null) }} />
    </TabsPrimitive.Root>
  )
}

export function EmptyState({
  icon,
  title,
  description,
  goTo,
}: {
  icon: React.ReactNode
  title: string
  description: React.ReactNode
  goTo?: { tab: string; onSelect: () => void }
}): React.ReactElement {
  return (
    <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed px-6 py-14 text-center">
      <span className="flex h-10 w-10 items-center justify-center rounded-full bg-muted text-muted-foreground [&_svg]:h-5 [&_svg]:w-5">
        {icon}
      </span>
      <div className="flex max-w-md flex-col gap-1">
        <p className="text-sm font-medium">{title}</p>
        <p className="text-sm text-muted-foreground">{description}</p>
      </div>
      {goTo !== undefined && (
        <Button size="sm" variant="outline" className="mt-1" onClick={goTo.onSelect}>
          Go to {goTo.tab}
        </Button>
      )}
    </div>
  )
}

function LockedNotice({ children }: { children: React.ReactNode }): React.ReactElement {
  return (
    <p className="flex items-center gap-2 rounded-md border bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
      <Lock className="h-3.5 w-3.5 shrink-0" />
      {children}
    </p>
  )
}

const LOCKED_MESSAGE = 'Locked, so the configuration can no longer change.'

export function configurationTab({
  locked,
  title,
  description,
  lockedMessage = LOCKED_MESSAGE,
  content,
}: {
  locked: boolean
  title: string
  description: React.ReactNode
  lockedMessage?: string
  content: React.ReactNode
}): EntityTab<'configuration'> {
  return {
    key: 'configuration',
    label: (
      <>
        Configuration
        {locked && <Lock aria-label="Locked" className="h-3 w-3" />}
      </>
    ),
    title,
    description,
    notice: locked ? <LockedNotice>{lockedMessage}</LockedNotice> : undefined,
    content,
  }
}

export function ConfigSection({
  title,
  description,
  aside,
  children,
}: {
  title: string
  description: React.ReactNode
  aside?: React.ReactNode
  children: React.ReactNode
}): React.ReactElement {
  return (
    <section className="flex flex-col gap-3">
      <div className="flex items-start justify-between gap-4">
        <div className="flex flex-col gap-0.5">
          <h3 className="text-sm font-medium">{title}</h3>
          <p className="text-xs text-muted-foreground">{description}</p>
        </div>
        {aside !== undefined && <div className="shrink-0 text-sm font-medium tabular-nums">{aside}</div>}
      </div>
      {children}
    </section>
  )
}
