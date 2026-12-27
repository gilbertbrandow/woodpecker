import * as React from 'react'
import { useState } from 'react'
import { useNavigate, useSearch } from '@tanstack/react-router'
import { useAuth } from '../context/auth'
import { api, type Subset } from '../lib/api'
import { Button } from '../components/ui/button'
import { Input } from '../components/ui/input'
import { SubsetsTable } from '../components/subsets/SubsetsTable'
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

  const canSubmit = name.trim().length > 0 && selectedSubset !== null && !submitting

  const handleSubmit = async (): Promise<void> => {
    if (!canSubmit) return
    setSubmitting(true)
    try {
      const schedule = await api.schedules.create(name.trim(), selectedSubset.id)
      void navigate({ to: '/app/schedules/$scheduleId', params: { scheduleId: String(schedule.id) } })
    } catch {
      setSubmitting(false)
    }
  }

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6">
      <h1 className="mb-6 text-xl font-semibold">New schedule</h1>

      {subsetsTotal === 0 ? (
        <p className="text-sm text-muted-foreground">
          No locked subsets available. Subsets must be locked before they can be used in a schedule.
        </p>
      ) : (
        <form onSubmit={(e) => { e.preventDefault(); void handleSubmit() }} className="flex flex-col gap-6">
          <div className="flex flex-col gap-1.5">
            <label className="text-sm font-medium" htmlFor="schedule-name">
              Schedule name
            </label>
            <Input
              id="schedule-name"
              value={name}
              onChange={(e) => { setName(e.target.value); }}
              placeholder="e.g. 5-cycle spaced repetition"
              maxLength={100}
              // eslint-disable-next-line jsx-a11y-x/no-autofocus -- the field is the page's single task, so focus on arrival is intended
              autoFocus
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-medium">Subset</span>
            <SubsetsTable
              selectedId={selectedSubset?.id ?? null}
              onSelect={(subset) => { setSelectedSubset(subset); }}
              onCountChange={(total) => { setSubsetsTotal(total); }}
            />
            {selectedSubset !== null && (
              <p className="text-xs text-muted-foreground">
                Selected: <span className="font-medium text-foreground">{selectedSubset.name}</span>
              </p>
            )}
          </div>

          <Button type="submit" disabled={!canSubmit} className="self-start">
            {submitting ? 'Creating…' : 'Create schedule'}
          </Button>
        </form>
      )}
    </div>
  )
}
