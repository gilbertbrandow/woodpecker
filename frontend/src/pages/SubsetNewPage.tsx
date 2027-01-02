import type * as React from 'react'
import { useState, useEffect } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { Plus } from 'lucide-react'
import { useAuth } from '../context/auth'
import { api } from '../lib/api'
import { Input } from '../components/ui/input'
import { EntityPage, configurationTab } from '../components/entity/EntityPage'

const MIN_COUNT = 5
const MAX_COUNT = 1000

function BasicsFields({
  name,
  size,
  onNameChange,
  onSizeChange,
}: {
  name: string
  size: string
  onNameChange: (v: string) => void
  onSizeChange: (v: string) => void
}): React.ReactElement {
  return (
    <div className="flex max-w-xl flex-col gap-5">
      <div className="flex flex-col gap-1.5">
        <label className="text-sm font-medium" htmlFor="subset-name">Name</label>
        <Input
          id="subset-name"
          value={name}
          onChange={(e) => { onNameChange(e.target.value) }}
          placeholder="e.g. Tactical patterns 1800–2000"
          maxLength={100}
          // eslint-disable-next-line jsx-a11y-x/no-autofocus -- the field is the page's single task, so focus on arrival is intended
          autoFocus
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <label className="text-sm font-medium" htmlFor="subset-size">Size</label>
        <div className="flex items-center gap-2">
          <Input
            id="subset-size"
            type="number"
            className="w-32"
            min={MIN_COUNT}
            max={MAX_COUNT}
            value={size}
            onChange={(e) => { onSizeChange(e.target.value) }}
          />
          <span className="text-sm text-muted-foreground">puzzles</span>
        </div>
        <p className="text-xs text-muted-foreground">
          Between {MIN_COUNT} and {MAX_COUNT}. The Woodpecker Method works best with a few hundred.
        </p>
      </div>
    </div>
  )
}

export function SubsetNewPage(): React.ReactElement | null {
  const { user, loading } = useAuth()
  const navigate = useNavigate()
  const [name, setName] = useState('')
  const [puzzleCount, setPuzzleCount] = useState('100')
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    if (!loading && !user) {
      void navigate({ to: '/' })
    }
  }, [user, loading, navigate])

  if (loading || !user) return null

  const countValue = parseInt(puzzleCount, 10)
  const countValid = !isNaN(countValue) && countValue >= MIN_COUNT && countValue <= MAX_COUNT
  let missing: string | null = null
  if (name.trim().length === 0) missing = 'Give the subset a name first.'
  else if (!countValid) missing = `Pick a size between ${MIN_COUNT} and ${MAX_COUNT}.`

  const create = (): void => {
    setSubmitting(true)
    api.subsets
      .create(name.trim(), countValue)
      .then((subset) => navigate({ to: '/app/subsets/$subsetId', params: { subsetId: String(subset.id) } }))
      .catch(() => { setSubmitting(false) })
  }

  return (
    <EntityPage
      identity={{
        concept: 'Subset',
        title: name.trim().length > 0 ? name : 'New subset',
        status: null,
        creator: user,
        dated: null,
        basics: [],
      }}
      tabs={[
        configurationTab({
          locked: false,
          title: 'Name and size',
          description: 'What the subset is called and how many puzzles it should hold. You choose where the puzzles come from next.',
          content: <BasicsFields name={name} size={puzzleCount} onNameChange={setName} onSizeChange={setPuzzleCount} />,
        }),
      ]}
      tab="configuration"
      onTabChange={() => undefined}
      primary={{ label: 'Create subset', icon: Plus, pending: submitting, disabledReason: missing, onSelect: create }}
    />
  )
}
