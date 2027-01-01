import type * as React from 'react'
import { useState, useRef, useMemo } from 'react'
import { ChevronDown, ChevronRight, ChevronLeft } from 'lucide-react'
import { Popover, PopoverContent, PopoverTrigger } from '../ui/popover'
import { Drawer, DrawerContent, DrawerTrigger } from '../ui/drawer'
import { StatusBadge } from '../StatusBadge'
import { api, type DashboardTrainingItem, type DashboardRunSlot, type RunStatus } from '../../lib/api'
import { cn } from '../../lib/utils'
import { useIsMobile } from '../../hooks/use-mobile'
import { buildRunSlots } from './runSlots'
import { runName } from '../../lib/progressCopy'

function trainingStatusBadge(status: DashboardTrainingItem['status']) {
  if (status === 'in_progress') return 'in_progress' as const
  return status
}

function runStatusBadge(status: RunStatus) {
  if (status === 'active') return 'in_progress' as const
  return status
}

function truncateLabel(label: string, maxLength: number): string {
  return label.length > maxLength ? label.slice(0, maxLength) + '…' : label
}

interface Props {
  trainings: DashboardTrainingItem[]
  runSlots: DashboardRunSlot[]
  selectedTrainingId: number | null
  selectedRunIndex: number | null
  onSelect: (trainingId: number, runIndex?: number) => void
}

export function TrainingRunPicker({
  trainings,
  runSlots,
  selectedTrainingId,
  selectedRunIndex,
  onSelect,
}: Props): React.ReactElement {
  const isMobile = useIsMobile()
  const [open, setOpen] = useState(false)
  const [stagedId, setStagedId] = useState<number | null>(selectedTrainingId)
  const [fetchedSlots, setFetchedSlots] = useState<DashboardRunSlot[]>([])
  const [loadingSlots, setLoadingSlots] = useState(false)
  const [fetchError, setFetchError] = useState(false)
  const [mobileStep, setMobileStep] = useState<'training' | 'run'>('training')

  const slotsCacheRef = useRef<Map<number, DashboardRunSlot[]>>(new Map())
  const fetchSeqRef = useRef(0)

  const stagedSlots = stagedId === selectedTrainingId ? runSlots : fetchedSlots

  const showSlots = (slots: DashboardRunSlot[]): void => {
    fetchSeqRef.current += 1
    setFetchedSlots(slots)
    setFetchError(false)
    setLoadingSlots(false)
  }

  const stageTraining = (trainingId: number): void => {
    setStagedId(trainingId)
    if (trainingId === selectedTrainingId) {
      showSlots([])
      return
    }

    const cached = slotsCacheRef.current.get(trainingId)
    if (cached) {
      showSlots(cached)
      return
    }

    fetchSeqRef.current += 1
    const seq = fetchSeqRef.current
    setLoadingSlots(true)
    setFetchError(false)
    const runCount = trainings.find((t) => t.id === trainingId)?.runCount ?? 0

    api.runs
      .list(trainingId)
      .then((runs) => {
        if (seq !== fetchSeqRef.current) return
        const slots = buildRunSlots(runs, runCount)
        slotsCacheRef.current.set(trainingId, slots)
        setFetchedSlots(slots)
      })
      .catch(() => {
        if (seq !== fetchSeqRef.current) return
        setFetchError(true)
      })
      .finally(() => {
        if (seq === fetchSeqRef.current) setLoadingSlots(false)
      })
  }

  const handleOpenChange = (next: boolean): void => {
    if (next && !open) {
      setStagedId(selectedTrainingId)
      showSlots([])
      setMobileStep('training')
    }
    setOpen(next)
  }

  const selectedTraining = useMemo(
    () => trainings.find((t) => t.id === selectedTrainingId),
    [trainings, selectedTrainingId],
  )
  const stagedTraining = useMemo(
    () => trainings.find((t) => t.id === stagedId),
    [trainings, stagedId],
  )

  const trigger = (
    <button
      type="button"
      className={cn(
        'flex h-8 w-full sm:w-auto sm:max-w-[400px] items-center gap-2 rounded-md border border-input bg-background pl-1 pr-3 text-sm',
        'hover:bg-accent hover:text-accent-foreground focus:outline-none focus:ring-1 focus:ring-ring',
        open && 'ring-1 ring-ring',
      )}
    >
      {selectedTraining && (
        <StatusBadge status={trainingStatusBadge(selectedTraining.status)} className="shrink-0" />
      )}
      <span className="font-medium truncate min-w-0">{selectedTraining?.scheduleName ?? '…'}</span>
      {selectedRunIndex !== null && (
        <span className="flex shrink-0 items-center gap-2">
          <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />
          <span>{runName(selectedRunIndex)}</span>
        </span>
      )}
      <ChevronDown className="h-4 w-4 text-muted-foreground shrink-0 ml-0.5" />
    </button>
  )

  const trainingList = trainings.map((t) => (
        <button
          key={t.id}
          type="button"
          onMouseEnter={() => { if (!isMobile) stageTraining(t.id) }}
          onClick={() => {
            if (isMobile) {
              stageTraining(t.id)
              setMobileStep('run')
            } else {
              onSelect(t.id)
              setOpen(false)
            }
          }}
          className={cn(
            'flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm',
            'hover:bg-accent hover:text-accent-foreground',
            !isMobile && stagedId === t.id && 'bg-accent text-accent-foreground',
          )}
        >
          <span className="flex-1 truncate">{t.scheduleName}</span>
          <StatusBadge status={trainingStatusBadge(t.status)} className="shrink-0" />
          {!isMobile && (
            <ChevronRight className={cn('h-3.5 w-3.5 shrink-0 transition-opacity', stagedId === t.id ? 'opacity-40' : 'opacity-0')} />
          )}
        </button>
  ))

  const renderRunList = (): React.ReactNode => {
    if (loadingSlots) return <p className="px-4 py-4 text-sm text-muted-foreground">Loading…</p>
    if (fetchError) return <p className="px-4 py-4 text-sm text-destructive">Failed to load runs</p>
    if (stagedSlots.length === 0) return <p className="px-4 py-4 text-sm text-muted-foreground">No runs</p>
    return stagedSlots.map((slot) => (
          <button
            key={slot.runIndex}
            type="button"
            disabled={!slot.selectable}
            onClick={() => {
              if (!slot.selectable || stagedId === null) return
              onSelect(stagedId, slot.runIndex)
              setOpen(false)
            }}
            className={cn(
              'flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left text-sm',
              slot.selectable
                ? 'hover:bg-accent hover:text-accent-foreground cursor-pointer'
                : 'opacity-40 cursor-not-allowed',
              stagedId === selectedTrainingId &&
                slot.runIndex === selectedRunIndex &&
                'bg-accent text-accent-foreground font-medium',
            )}
          >
            <span>{runName(slot.runIndex)}</span>
            <StatusBadge
              status={slot.status ? runStatusBadge(slot.status) : 'not_started'}
              className="shrink-0"
            />
          </button>
    ))
  }

  if (isMobile) {
    return (
      <Drawer open={open} onOpenChange={handleOpenChange}>
        <DrawerTrigger asChild>{trigger}</DrawerTrigger>
        <DrawerContent>
          <div className="flex max-h-[70dvh] flex-col overflow-hidden">
            {/* Header */}
            <div className="shrink-0 border-b px-4 py-3">
              {mobileStep === 'training' ? (
                <p className="text-sm text-muted-foreground">Select training</p>
              ) : (
                <button
                  type="button"
                  onClick={() => { setMobileStep('training'); }}
                  className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
                >
                  <ChevronLeft className="h-4 w-4 shrink-0" />
                  {stagedTraining?.scheduleName ?? 'Select run'}
                </button>
              )}
            </div>
            {/* Scrollable list */}
            <div className="flex flex-col overflow-y-auto pb-8">
              {mobileStep === 'training' ? trainingList : renderRunList()}
            </div>
          </div>
        </DrawerContent>
      </Drawer>
    )
  }

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      <PopoverContent align="end" sideOffset={8} className="w-auto p-0 overflow-hidden">
        <div className="flex divide-x divide-border">
          {/* Left panel — trainings */}
          <div className="flex flex-col w-80">
            <p className="px-4 pt-3 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              Training
            </p>
            <div className="flex flex-col pb-2 max-h-72 overflow-y-auto">
              {trainingList}
            </div>
          </div>
          {/* Right panel — runs */}
          <div className="flex flex-col w-64">
            <p className="px-4 pt-3 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground truncate">
              {stagedTraining ? truncateLabel(stagedTraining.scheduleName, 22) : 'Run'}
            </p>
            <div className="flex flex-col pb-2 max-h-72 overflow-y-auto">
              {renderRunList()}
            </div>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  )
}
