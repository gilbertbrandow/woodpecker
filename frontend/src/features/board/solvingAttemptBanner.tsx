import type * as React from 'react'
import type { RunTrainingItemAttemptView } from '../../lib/api'
import { PracticeBanner } from './PracticeBanner'
import { TryCountBanner } from './TryCountBanner'

interface BannerInputs {
  attempt: Pick<RunTrainingItemAttemptView['attempt'], 'attemptType'>
  runTrainingItem: Pick<RunTrainingItemAttemptView['runTrainingItem'], 'currentTryNumber' | 'maxTriesPerItem'>
}

export function solvingAttemptBanner(view: BannerInputs, compact: boolean): React.ReactElement | null {
  if (view.attempt.attemptType === 'practice') return <PracticeBanner compact={compact} />
  const { currentTryNumber, maxTriesPerItem } = view.runTrainingItem
  if (maxTriesPerItem <= 1) return null
  return <TryCountBanner current={currentTryNumber} max={maxTriesPerItem} compact={compact} />
}
