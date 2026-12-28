import type { TrainingItemSource } from './api'

const SOURCE_RANK: Record<TrainingItemSource, number> = {
  LICHESS_TACTIC: 0,
  SCRAPED_POSITIONAL: 1,
  DECOY: 2,
}

export const SOURCE_ORDER: readonly TrainingItemSource[] = (Object.keys(SOURCE_RANK) as TrainingItemSource[]).sort(
  (a, b) => SOURCE_RANK[a] - SOURCE_RANK[b],
)

export function sortBySourceOrder<T>(items: readonly T[], sourceOf: (item: T) => TrainingItemSource): T[] {
  return [...items].sort((a, b) => SOURCE_RANK[sourceOf(a)] - SOURCE_RANK[sourceOf(b)])
}

export const SOURCE_NAMES: Record<TrainingItemSource, string> = {
  LICHESS_TACTIC: 'Lichess Tactics',
  SCRAPED_POSITIONAL: 'Scraped Positional',
  DECOY: 'Decoys',
}

export const SOURCE_ROUTES = {
  LICHESS_TACTIC: '/app/sources/lichess-tactics',
  SCRAPED_POSITIONAL: '/app/sources/scraped-positional-puzzles',
  DECOY: '/app/sources/decoys',
} as const satisfies Record<TrainingItemSource, string>
