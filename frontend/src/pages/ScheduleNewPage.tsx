import * as React from 'react'
import { useState } from 'react'
import { useNavigate, useSearch } from '@tanstack/react-router'
import { CalendarPlus } from 'lucide-react'
import { useAuth } from '../context/auth'
import { api, type Subset } from '../lib/api'
import { Input } from '../components/ui/input'
import { SubsetsTable } from '../components/subsets/SubsetsTable'
import { EntityPage, configurationTab } from '../components/entity/EntityPage'
import { subsetBasic } from '../components/entity/entityBasics'
import { ignoreHandledError } from '../lib/noop'

export function ScheduleNewPage(): React.ReactElement | null {
  const { user, loading } = useAuth()
  const navigate = useNavigate()
  const [name, setName] = useState('')
  const [selectedSubset, setSelectedSubset] = useState<Subset | null>(null)
  const [subsetsTotal, setSubsetsTotal] = useState<number | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const { subsetId: preselectedSubsetId } = useSearch({ from: '/app/app-shell/schedules/new' })

  React.useEffect(() => {
    if (preselectedSubsetId === undefined) return
    api.subsets
      .get(preselectedSubsetId)
      .then((subset) => {
        if (subset.status === 'locked') setSelectedSubset(subset)
      })
      .catch(ignoreHandledError)
  }, [preselectedSubsetId])

  React.useEffect(() => {
    if (!loading && !user) {
      void navigate({ to: '/' })
    }
  }, [user, loading, navigate])

  if (loading || !user) return null

  let missing: string | null = null
  if (name.trim().length === 0) missing = 'Give the schedule a name first.'
  else if (selectedSubset === null) missing = 'Pick a locked subset first.'

  const create = (): void => {
    if (selectedSubset === null) return
    setSubmitting(true)
    api.schedules
      .create(name.trim(), selectedSubset.id)
      .then((schedule) => navigate({ to: '/app/schedules/$scheduleId', params: { scheduleId: String(schedule.id) } }))
      .catch(() => { setSubmitting(false) })
  }

  const fields = (
    <div className="flex flex-col gap-6">
      <div className="flex max-w-xl flex-col gap-1.5">
        <label className="text-sm font-medium" htmlFor="schedule-name">Name</label>
        <Input
          id="schedule-name"
          value={name}
          onChange={(e) => { setName(e.target.value) }}
          placeholder="e.g. 5-cycle spaced repetition"
          maxLength={100}
          // eslint-disable-next-line jsx-a11y-x/no-autofocus -- the field is the page's single task, so focus on arrival is intended
          autoFocus
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-medium">Subset</span>
        {subsetsTotal === 0 ? (
          <p className="text-sm text-muted-foreground">No locked subsets yet. A subset must be locked before a schedule can train it.</p>
        ) : (
          <SubsetsTable
            selectedId={selectedSubset?.id ?? null}
            onSelect={(subset) => { setSelectedSubset(subset) }}
            onCountChange={(total) => { setSubsetsTotal(total) }}
          />
        )}
      </div>
    </div>
  )

  return (
    <EntityPage
      identity={{
        concept: 'Schedule',
        title: name.trim().length > 0 ? name : 'New schedule',
        status: null,
        creator: user,
        dated: null,
        basics: selectedSubset === null ? [] : [subsetBasic(selectedSubset.id, selectedSubset.name, selectedSubset.puzzleCount)],
      }}
      tabs={[
        configurationTab({
          locked: false,
          title: 'Name and subset',
          description: 'What the schedule is called and which locked subset it trains. You set the runs and breaks next.',
          content: fields,
        }),
      ]}
      tab="configuration"
      onTabChange={() => undefined}
      primary={{ label: 'Create schedule', icon: CalendarPlus, pending: submitting, disabledReason: missing, onSelect: create }}
    />
  )
}
