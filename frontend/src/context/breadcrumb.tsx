import type * as React from 'react'
import { createContext, use, useState, useCallback, useMemo } from 'react'
import { noop } from '../lib/noop'

export interface BreadcrumbParent { label: string; to: string }

interface BreadcrumbContextValue {
  title: string | null
  concept: string | null
  dynamicParents: BreadcrumbParent[]
  setTitle: (title: string | null, dynamicParents?: BreadcrumbParent[], concept?: string | null) => void
}

const BreadcrumbContext = createContext<BreadcrumbContextValue>({
  title: null,
  concept: null,
  dynamicParents: [],
  setTitle: noop,
})
BreadcrumbContext.displayName = 'BreadcrumbContext'

interface Crumb {
  title: string | null
  concept: string | null
  dynamicParents: BreadcrumbParent[]
}

const EMPTY_CRUMB: Crumb = { title: null, concept: null, dynamicParents: [] }

export function BreadcrumbProvider({ children }: { children: React.ReactNode }): React.ReactElement {
  const [crumb, setCrumb] = useState<Crumb>(EMPTY_CRUMB)

  const setTitle = useCallback((t: string | null, parents?: BreadcrumbParent[], c?: string | null) => {
    setCrumb({ title: t, concept: c ?? null, dynamicParents: parents ?? [] })
  }, [])

  const value = useMemo(() => ({ ...crumb, setTitle }), [crumb, setTitle])

  return (
    <BreadcrumbContext value={value}>
      {children}
    </BreadcrumbContext>
  )
}

export function useBreadcrumbContext(): BreadcrumbContextValue {
  return use(BreadcrumbContext)
}
