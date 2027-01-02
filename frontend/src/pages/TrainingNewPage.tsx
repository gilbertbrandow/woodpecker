import * as React from 'react'
import { useState } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { useAuth } from '../context/auth'
import { api, type ScheduleSummary } from '../lib/api'
import { SchedulesTable } from '../components/schedules/SchedulesTable'
import { EntityPage, configurationTab } from '../components/entity/EntityPage'
import { scheduleBasic } from '../components/entity/entityBasics'
import { startTrainingAction } from '../components/entity/entityActions'
import { useActiveRun } from '../hooks/useActiveRun'

export function TrainingNewPage(): React.ReactElement | null {
  const { user, loading } = useAuth()
  const navigate = useNavigate()
  const { data: activeRun } = useActiveRun()
  const [selectedSchedule, setSelectedSchedule] = useState<ScheduleSummary | null>(null)
  const [enrolling, setEnrolling] = useState(false)

  React.useEffect(() => {
    if (!loading && !user) {
      void navigate({ to: '/' })
    }
  }, [user, loading, navigate])

  if (loading || !user) return null

  const enroll = async (): Promise<void> => {
    if (!selectedSchedule) return
    setEnrolling(true)
    try {
      const training = await api.training.create(selectedSchedule.id)
      try {
        const run = await api.runs.start(training.id, 0)
        void navigate({ to: '/app/runs/$runId/solve', params: { runId: String(run.id) } })
      } catch {
        void navigate({ to: '/app/training/$trainingId', params: { trainingId: String(training.id) } })
      }
    } catch {
      setEnrolling(false)
    }
  }

  return (
    <EntityPage
      identity={{
        concept: 'Training',
        title: selectedSchedule?.name ?? 'New training',
        status: null,
        creator: user,
        dated: null,
        basics: selectedSchedule === null ? [] : [scheduleBasic(selectedSchedule.id, selectedSchedule.name)],
      }}
      tabs={[
        configurationTab({
          locked: false,
          title: 'Which schedule to train',
          description: 'Pick a locked schedule. Its first run starts right away, and you set goals for each run afterwards.',
          content: (
            <SchedulesTable
              selectedId={selectedSchedule?.id ?? null}
              onSelect={(schedule) => { setSelectedSchedule(schedule) }}
            />
          ),
        }),
      ]}
      tab="configuration"
      onTabChange={() => undefined}
      primary={startTrainingAction(() => void enroll(), enrolling, activeRun, selectedSchedule === null ? 'Pick a schedule first.' : null)}
    />
  )
}
