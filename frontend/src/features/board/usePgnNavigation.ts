import { useState, useMemo } from 'react'
import type { RunTrainingItemAttemptView, RunTrainingItemOverview, TrainingItemMetaPgnDisplay } from '../../lib/api'
import { buildLivePgnDisplay, buildContextMoves } from './boardPage.helpers'
import type { Mode, PlySelection, FailedModeWrongMove } from './boardPage.helpers'

interface UsePgnNavigationParams {
  mode: Mode
  solvingView: RunTrainingItemAttemptView | null
  session: {
    allPliesPlayed: string[]
    movesPlayed: string[]
    failedRetryPlies: string[]
    failedModeWrongMoves: FailedModeWrongMove[]
    liveFocusStatus: 'in_progress' | 'solved' | 'failed'
  }
  overview: RunTrainingItemOverview | null
  boardKey: number
  // When spectating another user's attempt, pass their pgn here so that
  // selectedPly auto-selection and navigation operate on the correct PGN.
  overviewPgnDisplayOverride?: TrainingItemMetaPgnDisplay | null
}

export interface PgnNavigationResult {
  pgnDisplay: TrainingItemMetaPgnDisplay | null
  selectedPly: PlySelection | null
  setSelectedPly: (ply: PlySelection | null) => void
  isAtHead: boolean
}

function latestSolvingPly(display: TrainingItemMetaPgnDisplay | null): PlySelection | null {
  if (display === null || display.mainline.length === 0) return null
  let targetIndex = display.mainline.length - 1
  while (targetIndex > 0 && display.mainline[targetIndex].moveStatus === null) {
    targetIndex--
  }
  // Walk back past context moves too — auto-select the last actual solving move.
  while (targetIndex > 0 && display.mainline[targetIndex].moveStatus === 'context') {
    targetIndex--
  }
  return { line: 'main', index: targetIndex }
}

function liveHeadIndex(display: TrainingItemMetaPgnDisplay | null): number | null {
  if (display === null) return null
  const lastIdx = display.mainline.length - 1
  if (display.mainline.at(-1)?.moveStatus !== 'wrong') return lastIdx
  return lastIdx >= 1 ? lastIdx - 1 : null
}

export function usePgnNavigation({
  mode,
  solvingView,
  session,
  overview,
  boardKey,
  overviewPgnDisplayOverride,
}: UsePgnNavigationParams): PgnNavigationResult {
  const livePgnDisplay = useMemo((): TrainingItemMetaPgnDisplay | null => {
    if (mode === 'overview') return null
    if (!solvingView) return null
    const hasWrongMove = mode === 'failed' || session.liveFocusStatus === 'failed'
    const firstWrongMove = hasWrongMove
      ? (session.movesPlayed[session.movesPlayed.length - 1] ?? undefined)
      : undefined
    return buildLivePgnDisplay(
      solvingView.trainingItem.fen,
      session.allPliesPlayed,
      firstWrongMove,
      mode === 'failed' ? session.failedRetryPlies : [],
      mode === 'failed' ? session.failedModeWrongMoves : [],
      solvingView.trainingItem.prelude,
    )
  }, [mode, solvingView, session])

  const overviewPgnDisplay = useMemo((): TrainingItemMetaPgnDisplay | null => {
    const raw = overviewPgnDisplayOverride !== undefined
      ? overviewPgnDisplayOverride
      : (overview?.pgn ?? null)
    if (raw === null) return null
    // Always take the prelude from the overview: solvingView can still hold the
    // last puzzle that was played (e.g. after navigating back via the attempt
    // strip), and its game moves would be prepended to this puzzle's PGN.
    const prelude = overview?.trainingItem.prelude ?? []
    if (prelude.length === 0) return raw
    const contextMoves = buildContextMoves(prelude)
    return contextMoves.length > 0 ? { ...raw, mainline: [...contextMoves, ...raw.mainline] } : raw
  }, [overview, overviewPgnDisplayOverride])

  const pgnDisplay = mode === 'overview' ? overviewPgnDisplay : livePgnDisplay

  const [selectedPly, setSelectedPly] = useState<PlySelection | null>(
    () => (mode === 'overview' ? latestSolvingPly(overviewPgnDisplay) : null),
  )
  const [syncedFrom, setSyncedFrom] = useState({ boardKey, overviewPgnDisplay, mode, overview })
  const boardChanged = syncedFrom.boardKey !== boardKey
  const modeChanged = syncedFrom.mode !== mode
  const overviewChanged = modeChanged || syncedFrom.overviewPgnDisplay !== overviewPgnDisplay || syncedFrom.overview !== overview
  if (boardChanged || overviewChanged) {
    setSyncedFrom({ boardKey, overviewPgnDisplay, mode, overview })
    let next = selectedPly
    if (boardChanged) next = null
    if (overviewChanged && mode === 'overview') next = latestSolvingPly(overviewPgnDisplay)
    // Reset to head whenever we enter failed mode so a stale selectedPly from
    // focus-mode navigation doesn't leave isAtHead false (disabling Hint/Solution).
    if (modeChanged && mode === 'failed') next = null
    if (next !== selectedPly) setSelectedPly(next)
  }

  const liveHeadIdx = liveHeadIndex(livePgnDisplay)

  const [prevLiveHeadIdx, setPrevLiveHeadIdx] = useState<number | null>(liveHeadIdx)
  if (liveHeadIdx !== prevLiveHeadIdx) {
    setPrevLiveHeadIdx(liveHeadIdx)
    if (mode !== 'overview' && selectedPly?.line === 'main' && selectedPly.index === prevLiveHeadIdx) {
      setSelectedPly(null)
    }
  }

  const isAtHead =
    selectedPly === null ||
    (liveHeadIdx !== null && selectedPly.line === 'main' && selectedPly.index === liveHeadIdx)

  return { pgnDisplay, selectedPly, setSelectedPly, isAtHead }
}
