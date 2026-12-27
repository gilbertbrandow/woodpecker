import { useEffect } from 'react'
import { useBreadcrumbContext, type BreadcrumbParent } from '../context/breadcrumb'

export function useSetBreadcrumbTitle(
  title: string | null | undefined,
  dynamicParents?: BreadcrumbParent[],
  concept?: string | null,
): void {
  const { setTitle } = useBreadcrumbContext()
  const parentsJson = dynamicParents ? JSON.stringify(dynamicParents) : null

  useEffect(() => {
    const parents = parentsJson ? (JSON.parse(parentsJson) as BreadcrumbParent[]) : undefined
    setTitle(title ?? null, parents, concept ?? null)
    return () => { setTitle(null); }
  }, [title, parentsJson, concept, setTitle])
}
