import { useMemo } from 'react'
import { SubsetFilterContent, SubsetFilterSelector } from '../components/subsets/SubsetPicker'
import { api } from '../lib/api'
import type { SubsetPickerOption } from '../components/subsets/SubsetPickerItem'
import type { EntityFilterSpec } from '../components/ServerDataTable'
import { LibraryBig } from 'lucide-react'

// Returns a ready-made ServerDataTable EntityFilterSpec for a subset selector filter.
// Pass the urlKey that matches the backend query param (e.g. 'subsetId').
export function useSubsetFilterSpec<K extends string>(urlKey: K, label = 'Subset'): EntityFilterSpec<SubsetPickerOption> & { key: K } {
  return useMemo<EntityFilterSpec<SubsetPickerOption> & { key: K }>(() => ({
    type: 'entity',
    key: urlKey,
    label,
    icon: LibraryBig,
    editorClassName: 'w-96 max-w-[calc(100vw-2rem)]',
    render: (value, onChange) => (
      <SubsetFilterSelector value={value} onChange={onChange} />
    ),
    renderContent: (value, onChange) => (
      <SubsetFilterContent value={value} onChange={onChange} />
    ),
    serialize: (subsets) => subsets.map((s) => String(s.id)),
    resolveInstant: () => null,
    resolveIds: (ids) => api.subsets.getByIds(ids.map(Number)),
    getChipLabel: (subsets) => {
      if (subsets.length === 0) return ''
      if (subsets.length === 1) return subsets[0].name
      return `${subsets.length} subsets`
    },
    renderChipValue: (subsets, pendingCount) => {
      if (subsets.length === 0 && pendingCount > 0) {
        return <span className="inline-block h-3 w-16 animate-pulse rounded bg-muted" />
      }
      if (subsets.length === 0) return null
      const label = subsets.length === 1 ? subsets[0].name : `${subsets.length} subsets`
      return <span className="font-medium text-foreground">{label}</span>
    },
  }), [urlKey, label])
}
