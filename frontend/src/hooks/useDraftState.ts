import { useState } from 'react'

export function useDraftState<TSource, TDraft>(
  source: TSource,
  toDraft: (source: TSource) => TDraft,
): [TDraft, (draft: TDraft) => void] {
  const [state, setState] = useState(() => ({ source, draft: toDraft(source) }))
  if (!Object.is(state.source, source)) {
    const next = { source, draft: toDraft(source) }
    setState(next)
    return [next.draft, (draft) => { setState({ source, draft }) }]
  }
  return [state.draft, (draft) => { setState({ source, draft }) }]
}
