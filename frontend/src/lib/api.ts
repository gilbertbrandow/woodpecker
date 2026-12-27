import { request } from './request'
import { tableContracts } from '../generated/tableContracts'
import { tableSource } from './tableContract'
export { ApiError } from './request'

// ---------------------------------------------------------------------------
// Table params — shared serialiser for ServerDataTable → backend
// ---------------------------------------------------------------------------

// Structural alias for ServerDataTable's FetchParams — defined here to keep
// api.ts free of UI-layer imports. All api list methods accept this type so
// fetchData callbacks can call them directly with no manual field mapping.
//
// Wire format:
//   page=1&pageSize=20&q=text
//   userId=is&userId=1&userId=2   (repeated params; op prefix from entity/multi filters)
//   status=is&status=active
//
// Filter key names must match the backend param names exactly. Search is
// always keyed 'q' on both sides.
export interface TableParams { filters: Record<string, string[]>; page: number; pageSize: number; sort?: { key: string; dir: 'asc' | 'desc' } }

// Serialises TableParams to URLSearchParams. Exported so callers can build
// custom requests (e.g. with extra fixed params) without going through an
// api method.
export function tableParamsToUrl({ filters, page, pageSize, sort }: TableParams): URLSearchParams {
  const p = new URLSearchParams({ page: String(page), pageSize: String(pageSize) })
  for (const [key, values] of Object.entries(filters))
    for (const v of values) p.append(key, v)
  if (sort) p.set('sort', `${sort.key}:${sort.dir}`)
  return p
}

export interface UserRef {
  id: number
  displayName: string
  avatarUrl: string | null
  isPresent: boolean
  countryCode: string | null
}

export interface AuthUser {
  status: 'active'
  id: number
  username: string
  displayName: string
  avatarUrl: string | null
  isPresent: boolean
  countryCode: string | null
  boardTheme: string
  pieceTheme: string
  showTimerTenths: boolean
  soundEnabled: boolean
  soundTheme: string
  opponentMoveDelayMs: number
  animationDurationMs: number
  isSuperAdmin: boolean
}

export interface AdminUser {
  id: number
  lichessUsername: string
  displayName: string
  avatarUrl: string | null
  isPresent: boolean
  countryCode: string | null
  createdAt: string
  lastLoginAt: string | null
  lastSeenAt: string | null
  isSuperAdmin: boolean
}

export type AdminWaitlistStatus = 'joined' | 'whitelisted' | 'pending'

export interface AdminWaitlistEntry {
  id: number
  lichessUsername: string
  email: string | null
  createdAt: string
  updatedAt: string
  joinedAt: string | null
  status: AdminWaitlistStatus
}

export interface AdminWhitelistEntry {
  id: number
  lichessUsername: string
  createdAt: string
  isRegistered: boolean
}

export interface AdminStats {
  maxUsers: number
  activeUserCount: number
  waitlistCount: number
  whitelistCount: number
}

export interface OnboardingState {
  status: 'onboarding'
  lichessUsername: string
  avatarUrl: string | null
}

export interface WaitlistedState {
  status: 'waitlisted'
  email: string | null
}

export type AuthState = AuthUser | OnboardingState | WaitlistedState

export interface SettingsPayload {
  displayName?: string
  avatarUrl?: string
  countryCode?: string | null
  boardTheme?: string
  pieceTheme?: string
  showTimerTenths?: boolean
  soundEnabled?: boolean
  soundTheme?: string
  opponentMoveDelayMs?: number
  animationDurationMs?: number
}

export interface Subset {
  id: number
  name: string
  status: 'draft' | 'filled' | 'locked'
  puzzleCount: number
  activeCount?: number
  config: SubsetConfig | null
  createdAt: string
  lockedAt: string | null
  ownedBy: UserRef
  hasTrained?: boolean
  puzzleTypeMix?: PuzzleTypeShare[]
  ratingRange?: RatingRange | null
}

export interface LichessTacticSourceConfig {
  rating?: { min?: number; max?: number; mean?: number; sigma?: number }
  themes?: Record<string, number>
  openings?: { items?: string[]; strength?: number }
}

export interface ScrapedPositionalSourceConfig {
  difficulty?: number[]
  themes?: string[]
  opening?: { items?: string[]; strength?: number }
}

export interface DecoySourceConfig {
  opening?: { items?: string[]; strength?: number }
  acceptedMovesCounts?: number[]
}

export type SourceEntry =
  | { source: 'LICHESS_TACTIC'; percentage: number; config: LichessTacticSourceConfig }
  | { source: 'SCRAPED_POSITIONAL'; percentage: number; config: ScrapedPositionalSourceConfig }
  | { source: 'DECOY'; percentage: number; config: DecoySourceConfig }

export interface SubsetRefEntry {
  subsetId: number
  percentage: number
  excludeSources?: string[]
}

export interface SubsetConfig {
  sources: SourceEntry[]
  subsetRefs?: SubsetRefEntry[]
  excludeSubsets?: number[]
}

export interface LichessTacticTheme { name: string; displayName: string | null; description: string | null }
export interface LichessTacticOpening { name: string; displayName: string; eco: string }
export interface TrainingItemOpening { name: string; displayName: string; eco: string }

export interface LichessTacticSourceMetadata {
  sourceType: 'LICHESS_TACTIC'
  displayId: string
  rating: number
  themes: LichessTacticTheme[]
}

export interface ScrapedPositionalSourceMetadata {
  sourceType: 'SCRAPED_POSITIONAL'
  internalId: number
  difficulty: ScrapedPositionalDifficulty
  themes: { name: string; displayName: string; description: string | null }[]
}

export interface DecoyAcceptedMove {
  uci: string
  cp: number
  dropCp: number
  line: string
}

export interface DecoySourceMetadata {
  sourceType: 'DECOY'
  acceptedMoves: DecoyAcceptedMove[]
  bestCp: number
  depth: number
  moveNumber: number
  themes: LichessTacticTheme[]
}

export interface DecoyOpeningCount {
  displayName: string
  count: number
}

export interface DecoySourceRunMetadata {
  totalDecoysAfterRun: number
  importedCount: number
  topOpenings: DecoyOpeningCount[]
  generatedAt: string
}

export interface DecoyGame {
  white: string
  black: string
  whiteTitle: string | null
  blackTitle: string | null
  whiteElo: number | null
  blackElo: number | null
  event: string | null
  date: string | null
  lichessId: string | null
}

export interface DecoyItem {
  id: number
  fen: string
  acceptedMoves: DecoyAcceptedMove[]
  bestCp: number
  depth: number
  moveNumber: number
  analysisUrl: string
  opening: TrainingItemOpening | null
  game: DecoyGame | null
}

export interface DecoyPage {
  puzzles: DecoyItem[]
  page: number
  pageSize: number
  totalPages: number
  total: number
}

export type SourceMetadata = LichessTacticSourceMetadata | ScrapedPositionalSourceMetadata | DecoySourceMetadata

export interface LichessTactic {
  trainingItemId: number
  puzzleId: string
  rating: number
  popularity: number
  nbPlays: number
  analysisUrl: string
  trainingUrl: string
  ratingDisplay: string
  themes: LichessTacticTheme[]
  opening: TrainingItemOpening | null
}

export type LichessTacticRow = LichessTactic & { sourceType: 'LICHESS_TACTIC' }

export interface ScrapedPositionalRow {
  trainingItemId: number
  sourceType: 'SCRAPED_POSITIONAL'
  internalId: number
  analysisUrl: string
  trainingUrl: string | null
  ratingDisplay: string | null
  difficulty: number
  difficultyLabel: string
  difficultyMinRating: number | null
  difficultyMaxRating: number | null
  themes: { name: string; displayName: string }[]
  opening: TrainingItemOpening | null
}

export interface DecoyRow {
  trainingItemId: number
  sourceType: 'DECOY'
  bestCp: number
  analysisUrl: string
  trainingUrl: string | null
  ratingDisplay: string | null
  opening: TrainingItemOpening | null
}

export type TrainingItemRow = LichessTacticRow | ScrapedPositionalRow | DecoyRow

export type SortColumn = 'rating' | 'popularity' | 'nb_plays'
export type SortOrder = 'asc' | 'desc'

export interface LichessTacticPage {
  puzzles: LichessTactic[]
  page: number
  pageSize: number
  totalPages: number
  total: number
}

export interface TrainingItemPage {
  puzzles: TrainingItemRow[]
  page: number
  pageSize: number
  totalPages: number
  total: number
}

export interface LichessTacticStats {
  count: number
  ratingBuckets: { min: number; max: number; count: number }[]
  themes: { name: string; displayName: string; description: string; count: number }[]
  openings: { name: string; displayName: string; count: number }[]
  avgPopularity: number
  avgNbPlays: number
  avgRating: number
  noOpeningCount: number
  ratingRange: { min: number | null; max: number | null; step: number }
}

export interface ScrapedPositionalStats {
  count: number
  difficultyDistribution: { value: number; label: string; count: number }[]
  themes: { name: string; displayName: string; count: number }[]
  openings: { name: string; displayName: string; count: number }[]
}

export interface DecoyStats {
  count: number
  openings: { name: string; displayName: string; count: number }[]
}

export interface SubsetStats {
  sources: {
    LICHESS_TACTIC?: LichessTacticStats
    SCRAPED_POSITIONAL?: ScrapedPositionalStats
    DECOY?: DecoyStats
  }
  totalActive: number
}

export interface Theme {
  name: string
  displayName: string | null
  description: string | null
}

export interface Opening {
  name: string
  displayName: string | null
  eco: string | null
}

export type TrainingItemSource = 'LICHESS_TACTIC' | 'DECOY' | 'SCRAPED_POSITIONAL'

export interface SourceListItem {
  sourceType: TrainingItemSource
  puzzleCount: number
  firstImported: string | null
  lastSynced: string | null
}

export interface TrainingItem {
  id: number
  sourceType: TrainingItemSource
  createdAt: string
}

export interface ScheduleRunDef {
  target_hours: number
  break_after_hours: number
}

export type PuzzleOrder = 'random' | 'fixed' | 'rating_asc' | 'rating_desc'

export interface ScheduleConfig {
  runs: ScheduleRunDef[]
  puzzle_order: PuzzleOrder
  failed_repetition: {
    mode: 'none' | 'queue'
    max_repeats?: number
  }
}

export interface ScheduleSummary {
  id: number
  name: string
  description: string | null
  status: 'draft' | 'locked'
  createdBy: UserRef
  subsetId: number
  subsetName: string
  subsetPuzzleCount: number
  runCount: number
  totalHours: number
  puzzleOrder: PuzzleOrder | null
  createdAt: string
  lockedAt: string | null
}

export interface ScheduleInsightPoint {
  date: string
  puzzlesPerDay: number
}

export interface RunTarget {
  runIndex: number
  targetAccuracy: number | null
  targetMinSolveSeconds: number | null
  targetMaxSolveSeconds: number | null
}

export interface TrainingRunInsight {
  runIndex: number
  avgSolveTimeMs: number | null
}

export interface TrainingInsights {
  runs: TrainingRunInsight[]
}

export interface TrainingProgressPoint {
  timeMs: number
  actual: number | null
  originalExpected: number | null
  updatedExpected: number | null
}

export interface TrainingProgressData {
  points: TrainingProgressPoint[]
  totalExpectedPuzzles: number
  nowMs: number
}

export type TrainingDetailState =
  | 'not_started'
  | 'active_run_ahead'
  | 'active_run_on_track'
  | 'active_run_behind'
  | 'active_run_overdue'
  | 'scheduled_break'
  | 'overdue_to_start_next_run'
  | 'completed'
  | 'aborted'

export interface TrainingDetailStatus {
  state: TrainingDetailState
  runIndex?: number
  runId?: number
  runStartedAt?: string
  runDeadlineAt?: string
  resolvedCount?: number
  totalItems?: number
  expectedResolvedByNow?: number
  expectedResolvedByTomorrow?: number
  puzzlesToSolveBeforeTomorrow?: number
  nextRunIndex?: number
  breakStartedAt?: string
  breakEndsAt?: string
  breakRemainingMs?: number
  elapsedSinceBreakEndMs?: number
  totalRuns?: number
  originalExpectedResolvedByNow: number
  actualResolved: number
  deltaPuzzlesVsOriginal: number
}

export type TrainingStatus = 'not_started' | 'in_progress' | 'completed' | 'aborted'

export interface TrainingScheduleSummary {
  id: number
  name: string
  description: string | null
  status: 'locked'
  totalHours: number
  runCount: number
  runs: { target_hours: number; break_after_hours: number }[]
  puzzleOrder: PuzzleOrder | null
  createdBy: UserRef
  subset: { id: number; name: string; puzzleCount: number }
}

export interface Training {
  id: number
  scheduleId: number
  status: TrainingStatus
  startedAt: string
  completedAt: string | null
  abortedAt: string | null
  owner: UserRef
  runTargets: RunTarget[]
  schedule: TrainingScheduleSummary
}

export type TrainingState =
  | { state: 'not_started'; nextRunIndex: number; totalRuns: number }
  | { state: 'active_run_ahead' | 'active_run_on_track' | 'active_run_behind'; runIndex: number; runId: number; runStartedAt: string; runDeadlineAt: string; resolvedCount: number; totalItems: number; expectedResolvedByNow: number; expectedResolvedByTomorrow: number; puzzlesToSolveBeforeTomorrow: number }
  | { state: 'active_run_overdue'; runIndex: number; runId: number; runStartedAt: string; runDeadlineAt: string; resolvedCount: number; totalItems: number }
  | { state: 'scheduled_break'; nextRunIndex: number; breakStartedAt: string; breakEndsAt: string; breakRemainingMs: number }
  | { state: 'overdue_to_start_next_run'; nextRunIndex: number; breakEndsAt: string; elapsedSinceBreakEndMs: number }
  | { state: 'completed' }
  | { state: 'aborted' }

export interface MyTrainingSummary {
  id: number
  scheduleId: number
  scheduleName: string
  subsetId: number
  status: TrainingStatus
  totalRuns: number
  completedPuzzles: number
  totalPuzzles: number
  startedAt: string
  completedAt: string | null
  abortedAt: string | null
  trainingState: TrainingState
}

export type AllTrainingSummary = MyTrainingSummary & {
  user: UserRef
  subsetName: string
}

export interface TrainingPage {
  items: AllTrainingSummary[]
  total: number
}

export type SelectableUser = UserRef

export interface SelectableSchedule {
  id: number
  name: string
  status: string
}

export interface PuzzleTypeShare {
  source: TrainingItemSource
  percent: number
}

export interface RatingRange {
  min: number
  max: number
}

export interface SubsetSummary {
  puzzleTypeMix: PuzzleTypeShare[]
  ratingRange: RatingRange | null
}

export type SelectableSubset = SubsetSummary & {
  id: number
  name: string
  status: 'draft' | 'filled' | 'locked'
  puzzleCount: number
  ownedBy: UserRef
  createdAt: string
  lockedAt: string | null
  hasTrained: boolean
}

export type ParticipantInfo = UserRef & {
  startedAt: string
}

export interface InsightDatapoint {
  trainingId: number
  username: string
  runIndex: number
  accuracy: number
  totalSolveSeconds: number
}

export interface MyScheduleTraining {
  id: number
  scheduleId: number
  status: TrainingStatus
  startedAt: string
  completedAt: string | null
  abortedAt: string | null
}

export type RunStatus = 'active' | 'completed' | 'aborted' | 'not_started'

export interface LeaderboardRun {
  runId: number
  trainingId: number
  runIndex: number
  startedAt: string
  completedAt: string | null
  abortedAt: string | null
  status: RunStatus
  user: UserRef
  scheduleId: number
  scheduleName: string
  firstSolvedCount: number
  resolvedCount: number
  totalPuzzles: number
  accuracyPct: number | null
  avgRating: number | null
  avgSolveTimeMs: number | null
  avgTimeSolvedMs: number | null
  avgTimeFailedMs: number | null
  deltaAccuracyPct: number | null
}

export interface WeeklyLeaderboardRow {
  user: UserRef
  puzzlesAttempted: number
  lichessTacticPct: number | null
  scrapedPositionalPct: number | null
  decoyPct: number | null
  avgRating: number | null
  avgAccuracyPct: number | null
  avgSolveTimeMs: number | null
  scheduleNames: string[]
}

export type PositionStatus =
  | 'not_started'
  | 'in_progress'
  | 'solved'
  | 'solved_with_retries'
  | 'failed'

export type PaceChartTickKind =
  | 'start'
  | 'calendar'
  | 'deadline'
  | 'as_of'
  | 'domain_end'
  | 'projected_finish'
  | 'completed'
  | 'aborted'

export interface PaceChartLabelTick {
  timeMs: number
  kind: PaceChartTickKind
  shortLabel: string
}

export interface PaceChartPoint {
  timeMs: number
  actual: number | null
  required: number
  projection: number | null
  kind?: PaceChartTickKind
}

export interface PaceChartSummary {
  state:
    | 'active_ahead'
    | 'active_on_pace'
    | 'active_behind'
    | 'active_overdue'
    | 'completed'
    | 'aborted'
  resolvedItems: number
  totalItems: number
  remainingItems: number
  deltaItemsVsRequired: number
  deadlineDeltaMs: number
  projectedFinishMs: number | null
  completedAtMs: number | null
  abortedAtMs: number | null
  completedDeltaMs: number | null
  abortedDeltaMs: number | null
}

export interface RunTrainingItemAttemptEntry {
  id: number
  tryNumber: number
  status: 'in_progress' | 'solved' | 'failed'
  timeSpentMs: number | null
}

export interface RunTrainingItemFull {
  runTrainingItemId: number
  position: number
  positionStatus: PositionStatus
  source: SourceMetadata
  fen: string
  solution: (string | string[])[]
  maxTriesPerItem: number
  currentTryNumber: number
  currentAttemptId: number | null
  tries: RunTrainingItemAttemptEntry[]
  totalItems: number
  scheduleName: string
  runIndex: number
}

export interface PaceChartData {
  runStatus: 'active' | 'completed' | 'aborted'
  startMs: number
  deadlineMs: number
  asOfMs: number
  domainStartMs: number
  domainEndMs: number
  totalItems: number
  resolvedItems: number
  requiredResolvedAtAsOf: number
  projectedFinishMs: number | null
  labelTicks: PaceChartLabelTick[]
  series: PaceChartPoint[]
  summary: PaceChartSummary
}

export interface AccuracyChartData {
  points: number[]
  totalItems: number
  targetAccuracy: number | null
}

export interface RunAccuracySeries {
  runId: number
  user: UserRef
  runIndex: number
  scheduleId: number
  scheduleName: string
  isCompleted: boolean
  points: number[]
}

export interface SubsetRunRow {
  runId: number
  runIndex: number
  user: UserRef
  scheduleId: number
  scheduleName: string
  status: 'active' | 'completed'
  totalItems: number
  firstSolvedCount: number
  resolvedCount: number
  accuracyPct: number | null
  startedAt: string
}

export interface ActiveRun {
  runId: number
  scheduleName: string
  runIndex: number
}

export interface Run {
  id: number
  trainingId: number
  runIndex: number
  status: RunStatus
  startedAt: string
  completedAt: string | null
  abortedAt: string | null
  totalItems: number
  solvedCount: number
  solvedWithRetriesCount: number
  failedCount: number
  inProgressCount: number
  avgSolveTimeMs: number | null
  fastestSolveTimeMs: number | null
  currentRunTrainingItemId: number | null
  paceChart: PaceChartData | null
}

export interface RunSlot {
  id: number | null
  trainingId: number
  runIndex: number
  status: RunStatus
  scheduledStartAt: string | null
  startedAt: string | null
  completedAt: string | null
  abortedAt: string | null
  totalItems: number | null
  solvedCount: number | null
  solvedWithRetriesCount: number | null
  failedCount: number | null
  inProgressCount: number | null
  avgSolveTimeMs: number | null
  fastestSolveTimeMs: number | null
  currentRunTrainingItemId: number | null
  paceChart: PaceChartData | null
}

export interface RunTrainingItemListItem {
  runTrainingItemId: number
  position: number
  source: SourceMetadata
  positionStatus: PositionStatus
  tryCount: number
  timeMs: number | null
  analysisUrl: string
  trainingUrl: string | null
  ratingDisplay: string | null
}

export interface RunTrainingItemList {
  maxTriesPerItem: number
  items: RunTrainingItemListItem[]
  total: number
}

export interface Schedule {
  id: number
  name: string
  description: string | null
  subsetId: number
  status: 'draft' | 'locked'
  config: ScheduleConfig | null
  totalHours: number
  createdBy: UserRef
  createdAt: string
  lockedAt: string | null
}

export interface DisplayMove {
  san: string
  uci: string
  fen: string
  from: string
  to: string
  moveNumber: number
  isWhite: boolean
  moveStatus: 'correct' | 'wrong' | 'opponent' | 'context' | null
}

export interface TrainingItemMetaPgnDisplay {
  mainline: DisplayMove[]
  subvariations: DisplayMove[][] | null
}

export interface OverviewAttemptBoardView {
  terminalFen: string | null
  lastMove: [string, string] | null
  result: 'correct' | 'wrong' | null
}

export interface OverviewAttemptView {
  id: number
  runId: number
  runIndex: number
  runTrainingItemId: number
  tryNumber: number
  status: 'solved' | 'failed' | 'in_progress'
  startedAt: string
  completedAt: string | null
  timeSpentMs: number | null
  moves: string[][]
  attemptType: 'scored' | 'practice'
  isQualifying: boolean
  countsTowardsTraining: boolean
  countsTowardsProgress: boolean
  countsTowardsAccuracy: boolean
  countsTowardsAverageTime: boolean
  board: OverviewAttemptBoardView | null
  impact: {
    runProgressDeltaPct: number | null
    trainingProgressDeltaPct: number | null
    accuracyDeltaPct: number | null
    averageSolveTimeDeltaMs: number | null
  }
}

export interface AttemptHistoryRow {
  attemptId: number
  runId: number
  runTrainingItemId: number
  user: UserRef
  runIndex: number
  tryNumber: number
  countsTowardsTraining: boolean
  result: 'solved' | 'failed'
  timeSpentMs: number | null
  startedAt: string
  scheduleId: number
  scheduleName: string
  subsetId: number
  subsetName: string
}

export interface AttemptSpectateView {
  attemptId: number
  timeSpentMs: number | null
  board: OverviewAttemptBoardView | null
  pgn: TrainingItemMetaPgnDisplay | null
}


export interface ProgressRowView {
  label: string
  value: number
  tooltipLabel: string
  delta: number | null
}

export interface RunTrainingItemOverview {
  runTrainingItem: {
    id: number
    trainingItemId: number
    runId: number
    runIndex: number
    position: number
    status: PositionStatus
    triesRemaining: number
    maxTriesPerItem: number
    qualifyingAttemptId: number | null
    trainingId: number | null
    scheduleName: string | null
    scheduleId: number | null
    subsetId: number | null
  }
  trainingItem: {
    fen: string
    solution: (string | string[])[]
    prelude: string[]
    source: SourceMetadata
    analysisUrl: string
    trainingUrl: string | null
    opening: TrainingItemOpening | null
    game: DecoyGame | null
    ratingDisplay: string | null
  }
  selectedAttemptId: number | null
  pgn: TrainingItemMetaPgnDisplay | null
  attempts: OverviewAttemptView[]
  runPace: {
    chartData: PaceChartData | null
  }
  accuracyChart: AccuracyChartData
  stats: {
    runIndex: number
    accuracy: {
      valuePct: number | null
      deltaPct: number | null
      solvedCount: number
      resolvedCount: number
    }
    averageSolveTime: {
      valueMs: number | null
      deltaMs: number | null
      timeCount: number
    }
  }
  progress: {
    runProgress: ProgressRowView
    trainingProgress: ProgressRowView | null
  }
  actions: {
    runStatus: RunStatus
    retake: { enabled: boolean }
    analyze: { enabled: boolean; url: string | null }
    nextTrainingItem: { enabled: boolean; disabledReason: string | null }
  }
  timer: {
    targetMinSolveTenths: number | null
    targetMaxSolveTenths: number | null
  }
  runCompleteOverlay: {
    completedByAttemptId: number
    runId: number
    runIndex: number
    breakDuration: string | null
    isTrainingComplete: boolean
    summary: {
      totalItems: number
      solvedCount: number
      solvedWithRetriesCount: number
      failedCount: number
      accuracyPct: number | null
      averageSolveTimeMs: number | null
    }
  } | null
}

export interface SessionAttemptStripItemView {
  id: number
  tryNumber: number
  status: 'in_progress' | 'solved' | 'failed'
  attemptType: 'scored' | 'practice'
}

export interface RunTrainingItemAttemptView {
  runTrainingItem: {
    id: number
    trainingItemId: number
    runId: number
    runIndex: number
    position: number
    status: PositionStatus
    triesRemaining: number
    currentTryNumber: number
    maxTriesPerItem: number
    trainingId: number | null
    scheduleName: string | null
  }
  trainingItem: {
    fen: string
    solution: (string | string[])[]
    prelude: string[]
    source: SourceMetadata
    analysisUrl: string
    trainingUrl: string | null
    opening: TrainingItemOpening | null
    game: DecoyGame | null
    ratingDisplay: string | null
  }
  attempt: {
    id: number
    tryNumber: number
    startedAt: string
    attemptType: 'scored' | 'practice'
    countsTowardsTraining: boolean
    countsTowardsProgress: boolean
    countsTowardsAccuracy: boolean
    countsTowardsAverageTime: boolean
  }
  timer: {
    targetMinSolveTenths: number | null
    targetMaxSolveTenths: number | null
  }
  sessionAttempts: SessionAttemptStripItemView[]
}

export interface CompleteAttemptResult {
  completedAttemptId: number
  outcome: 'solved' | 'failed'
  runCompletedByThisAttempt: boolean
  overview: RunTrainingItemOverview
}

export type GetAttemptResponse =
  | { kind: 'active_attempt'; attemptView: RunTrainingItemAttemptView }
  | { kind: 'completed_attempt'; overviewUrl: string; overview: RunTrainingItemOverview }

export type ContinueRunResult =
  | { runCompleted: true; attemptView: null }
  | { runCompleted: false; attemptView: RunTrainingItemAttemptView }

export interface TrainingItemRunReference {
  runId: number
  runIndex: number
  runTrainingItemId: number
  hasAttempts: boolean
}

export type DashboardStatusCardState =
  | 'training_completed'
  | 'training_aborted'
  | 'run_completed'
  | 'active_run_ahead'
  | 'active_run_on_track'
  | 'active_run_behind'
  | 'active_run_overdue'
  | 'scheduled_break'
  | 'overdue_to_start_next_run'
  | 'not_started'

export type DashboardPrimaryAction =
  | { type: 'continue_run'; runId: number }
  | { type: 'start_run'; trainingId: number; runIndex: number }

export interface DashboardStatusCard {
  state: DashboardStatusCardState
  primaryAction: DashboardPrimaryAction | null
  completedAt?: string
  runIndex?: number
  runId?: number
  runStartedAt?: string
  runDeadlineAt?: string
  resolvedCount?: number
  totalItems?: number
  expectedResolvedByNow?: number
  expectedResolvedByTomorrow?: number
  puzzlesToSolveBeforeTomorrow?: number
  nextRunIndex?: number
  breakEndsAt?: string
  breakRemainingMs?: number
  elapsedSinceBreakEndMs?: number
  totalRuns?: number
}

export interface DashboardMetricCards {
  accuracy: { valuePct: number | null; deltaPct: number | null }
  avgSolveTime: { valueMs: number | null; deltaMs: number | null }
}

export interface DashboardTrainingItem {
  id: number
  scheduleName: string
  status: TrainingStatus
  runCount: number
}

export interface DashboardRunSlot {
  runIndex: number
  selectable: boolean
  runId: number | null
  status: RunStatus | null
}

export interface DashboardRunAccuracy {
  runIndex: number
  accuracyPct: number | null
  inProgress: boolean
  completed: boolean
}

export interface DashboardData {
  selectedTrainingId: number | null
  selectedRunIndex: number | null
  trainings: DashboardTrainingItem[]
  runSlots: DashboardRunSlot[]
  statusCard: DashboardStatusCard | null
  metricCards: DashboardMetricCards | null
  runsAccuracy: DashboardRunAccuracy[]
  progressCard: TrainingProgressData | null
  leaderboard: LeaderboardRun[]
}

export interface LichessTacticsThemeDetail {
  name: string
  displayName: string
  description: string
  count: number
}

export interface ScrapedPositionalDifficulty {
  value: number
  label: string
  minRating: number | null
  maxRating: number | null
}

export interface ScrapedPositionalPuzzle {
  internalId: number
  analysisUrl: string
  ratingDisplay: string | null
  difficulty: ScrapedPositionalDifficulty
  themes: { name: string; displayName: string }[]
  opening: { name: string; displayName: string; eco: string } | null
}

export interface ScrapedPositionalPage {
  puzzles: ScrapedPositionalPuzzle[]
  page: number
  pageSize: number
  totalPages: number
  total: number
}

export interface ScrapedPositionalDifficultyDetail {
  value: number
  label: string
  description: string
  minRating: number | null
  maxRating: number | null
  count: number
}

export interface ScrapedPositionalThemeDetail {
  name: string
  displayName: string
  description: string
  count: number
}

export interface ScrapedPositionalSourceRunMetadata {
  totalPositionalAfterRun: number
  difficultyCounts: ScrapedPositionalDifficultyDetail[]
  themes: ScrapedPositionalThemeDetail[]
  generatedAt: string
}

export interface LichessTacticsSourceRunMetadata {
  latestSourceImportRunId: number
  importedCount: number
  totalTacticsAfterRun: number
  tacticsWithThemesCount: number
  tacticsWithOpeningsCount: number
  minRating: number
  maxRating: number
  averageRating: number | null
  ratingBucketCounts: Record<string, number>
  themes: LichessTacticsThemeDetail[]
  openingCounts: Record<string, number>
  generatedAt: string
}

export const api = {
  auth: {
    me: (): Promise<AuthState> => request('/auth/me'),
    ping: (): Promise<void> => request('/auth/ping'),
    logout: (): Promise<void> => request('/auth/logout', { method: 'POST' }),
    completeOnboarding: (displayName: string): Promise<AuthUser> =>
      request('/auth/onboarding', { method: 'POST', body: JSON.stringify({ displayName }) }),
    updateWaitlistEmail: (email: string): Promise<WaitlistedState> =>
      request('/auth/waitlist/email', { method: 'PATCH', body: JSON.stringify({ email }) }),
  },
  health: {
    check: (): Promise<{ status: string }> => request('/health'),
  },
  settings: {
    update: (payload: SettingsPayload): Promise<AuthUser> =>
      request<AuthUser>('/settings', { method: 'PATCH', body: JSON.stringify(payload) }),
    refreshCountry: (): Promise<AuthUser> =>
      request<AuthUser>('/settings/refresh-country', { method: 'POST' }),
  },
  subsets: {
    list: (options?: { locked?: boolean }) =>
      tableSource<Subset>()(tableContracts.subsets, { params: { locked: options?.locked } }),
    listLocked: (limit = 20): Promise<{ items: Subset[]; total: number }> =>
      request(`/subsets?locked=true&pageSize=${limit}`),
    getByIds: (ids: number[]): Promise<SelectableSubset[]> =>
      ids.length === 0 ? Promise.resolve([]) : request(`/subsets/by-ids?ids=${ids.join(',')}`),
    get: (id: number): Promise<Subset> => request(`/subsets/${id}`),
    create: (name: string, puzzleCount: number): Promise<Subset> =>
      request('/subsets', { method: 'POST', body: JSON.stringify({ name, puzzleCount }) }),
    saveConfig: (id: number, puzzleCount: number, config: SubsetConfig): Promise<Subset> =>
      request(`/subsets/${id}/config`, {
        method: 'PATCH',
        body: JSON.stringify({ puzzleCount, config }),
      }),
    fill: (id: number): Promise<{ filled: number; requested: number }> =>
      request(`/subsets/${id}/fill`, { method: 'POST' }),
    clearTrainingItems: (id: number): Promise<void> =>
      request(`/subsets/${id}/puzzles`, { method: 'DELETE' }),
    delete: (id: number): Promise<void> => request(`/subsets/${id}`, { method: 'DELETE' }),
    lock: (id: number): Promise<Subset> => request(`/subsets/${id}/lock`, { method: 'POST' }),
    listRuns: (subsetId: number) =>
      tableSource<SubsetRunRow>()(tableContracts.subsetRuns, { path: { subset_id: subsetId } }),
    getTrainingItems: (
      id: number,
      page?: number,
      sort?: SortColumn,
      order?: SortOrder,
    ): Promise<TrainingItemPage> => {
      const params = new URLSearchParams()
      if (page !== undefined) params.set('page', String(page))
      if (sort) params.set('sort', sort)
      if (order) params.set('order', order)
      const qs = params.toString()
      return request(`/subsets/${id}/puzzles${qs ? `?${qs}` : ''}`)
    },
    discardTrainingItem: (id: number, trainingItemId: number): Promise<void> =>
      request(`/subsets/${id}/puzzles/${trainingItemId}`, { method: 'DELETE' }),
    restoreTrainingItem: (id: number, trainingItemId: number): Promise<void> =>
      request(`/subsets/${id}/puzzles/${trainingItemId}`, { method: 'PUT' }),
    getStats: (id: number): Promise<SubsetStats> => request(`/subsets/${id}/stats`),
  },
  schedules: {
    list: (options?: { locked?: boolean; subsetId?: number }) =>
      tableSource<ScheduleSummary>()(tableContracts.schedules, {
        params: { locked: options?.locked },
        filters: options?.subsetId !== undefined ? { subsetId: ['is', String(options.subsetId)] } : undefined,
      }),
    listLocked: (limit = 20): Promise<{ items: ScheduleSummary[]; total: number }> =>
      request(`/schedules?locked=true&pageSize=${limit}`),
    suggest: (limit = 8): Promise<SelectableSchedule[]> =>
      request(`/schedules/suggest?limit=${limit}`),
    search: (q: string, limit = 10): Promise<SelectableSchedule[]> =>
      request(`/schedules/search?q=${encodeURIComponent(q)}&limit=${limit}`),
    getByIds: (ids: number[]): Promise<SelectableSchedule[]> =>
      ids.length === 0 ? Promise.resolve([]) : request(`/schedules/by-ids?ids=${ids.join(',')}`),
    get: (id: number): Promise<Schedule> => request(`/schedules/${id}`),
    create: (name: string, subsetId: number): Promise<Schedule> =>
      request('/schedules', { method: 'POST', body: JSON.stringify({ name, subsetId }) }),
    update: (
      id: number,
      updates: { name?: string; description?: string | null; config?: ScheduleConfig | null },
    ): Promise<Schedule> =>
      request(`/schedules/${id}`, { method: 'PATCH', body: JSON.stringify(updates) }),
    lock: (id: number): Promise<Schedule> =>
      request(`/schedules/${id}/lock`, { method: 'POST' }),
    delete: (id: number): Promise<void> => request(`/schedules/${id}`, { method: 'DELETE' }),
    insights: (id: number): Promise<ScheduleInsightPoint[]> =>
      request<{ data: ScheduleInsightPoint[] }>(`/schedules/${id}/insights`).then((r) => r.data),
    getMyTraining: (scheduleId: number): Promise<MyScheduleTraining | null> =>
      request<{ training: MyScheduleTraining | null }>(`/schedules/${scheduleId}/training/me`)
        .then((r) => r.training),
    getParticipants: (id: number): Promise<{ count: number; participants: ParticipantInfo[] }> =>
      request(`/schedules/${id}/training/participants`),
    getTrainingInsights: (
      id: number,
      runs: number[],
      participants: number[],
    ): Promise<{ datapoints: InsightDatapoint[] }> =>
      request(
        `/schedules/${id}/training-insights?runs=${runs.join(',')}&participants=${participants.join(',')}`,
      ),
  },
  training: {
    create: (scheduleId: number): Promise<Training> =>
      request('/training', { method: 'POST', body: JSON.stringify({ scheduleId }) }),
    get: (id: number): Promise<Training> => request(`/training/${id}`),
    listMine: (): Promise<MyTrainingSummary[]> => {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone
      return request(`/training?tz=${encodeURIComponent(tz)}`)
    },
    listAll: (options?: { scheduleId?: number }) =>
      tableSource<AllTrainingSummary, TrainingPage>()(tableContracts.trainings, {
        params: { tz: Intl.DateTimeFormat().resolvedOptions().timeZone },
        filters: options?.scheduleId !== undefined ? { scheduleId: ['is', String(options.scheduleId)] } : undefined,
      }),
    setRunTarget: (
      trainingId: number,
      runIndex: number,
      target: { targetAccuracy: number | null; targetMinSolveSeconds: number | null; targetMaxSolveSeconds: number | null },
    ): Promise<RunTarget> =>
      request(`/training/${trainingId}/run-targets/${runIndex}`, {
        method: 'PUT',
        body: JSON.stringify(target),
      }),
    getCrossRunItem: (trainingId: number, trainingItemId: number): Promise<TrainingItemRunReference[]> =>
      request(`/training/${trainingId}/cross-run-item/${trainingItemId}`),
    getInsights: (trainingId: number): Promise<TrainingInsights> =>
      request(`/training/${trainingId}/insights`),
    getProgress: (trainingId: number): Promise<TrainingProgressData> =>
      request(`/training/${trainingId}/progress`),
    getDetailStatus: (trainingId: number, tz?: string): Promise<TrainingDetailStatus> =>
      request(`/training/${trainingId}/status${tz ? `?tz=${encodeURIComponent(tz)}` : ''}`),
    abort: (trainingId: number): Promise<Training> =>
      request(`/training/${trainingId}/abort`, { method: 'POST' }),
  },
  themes: {
    list: (): Promise<Theme[]> => request('/themes'),
  },
  openings: {
    search: (q: string): Promise<Opening[]> =>
      request(`/openings?q=${encodeURIComponent(q)}`),
  },
  runs: {
    getActive: (): Promise<ActiveRun | null> => request('/runs/active'),
    start: (trainingId: number, runIndex?: number): Promise<Run> =>
      request(`/training/${trainingId}/runs`, {
        method: 'POST',
        body: JSON.stringify(runIndex === undefined ? {} : { runIndex }),
      }),
    list: (trainingId: number): Promise<RunSlot[]> =>
      request<{ items: RunSlot[]; total: number }>(`/training/${trainingId}/runs`)
        .then((r) => r.items),
    get: (runId: number): Promise<Run> => {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone
      return request(`/runs/${runId}?tz=${encodeURIComponent(tz)}`)
    },
    listTrainingItems: (runId: number) =>
      tableSource<RunTrainingItemListItem, RunTrainingItemList>()(tableContracts.runTrainingItems, {
        path: { run_id: runId },
        select: (page) => ({ items: page.items, total: page.total }),
      }),
    getTrainingItem: (runId: number, runTrainingItemId: number): Promise<RunTrainingItemFull> =>
      request(`/runs/${runId}/training-items/${runTrainingItemId}`),
    getOverview: (
      runId: number,
      runTrainingItemId: number,
      attemptId?: number,
    ): Promise<{ overview: RunTrainingItemOverview; selectedAttemptId: number | null }> => {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone
      const p = new URLSearchParams({ tz })
      if (attemptId !== undefined) p.set('attempt', String(attemptId))
      return request(`/runs/${runId}/training-items/${runTrainingItemId}/overview?${p.toString()}`)
    },
    getAttempt: (
      runId: number,
      runTrainingItemId: number,
      attemptId: number,
    ): Promise<GetAttemptResponse> => {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone
      return request(`/runs/${runId}/training-items/${runTrainingItemId}/attempts/${attemptId}?tz=${encodeURIComponent(tz)}`)
    },
    startTrainingItem: (runId: number, runTrainingItemId: number): Promise<RunTrainingItemAttemptView> =>
      request(`/runs/${runId}/training-items/${runTrainingItemId}/attempts`, { method: 'POST' }),
    continue: (runId: number): Promise<ContinueRunResult> =>
      request(`/runs/${runId}/continue`, { method: 'POST' }),
    getAccuracySeries: (runId: number): Promise<RunAccuracySeries> =>
      request(`/runs/${runId}/accuracy-series`),
    getAccuracySeriesBatch: (runIds: number[]): Promise<RunAccuracySeries[]> =>
      request(`/runs/accuracy-series?ids=${runIds.join(',')}`),
  },
  trainingItems: {
    attemptHistory: <T>(trainingItemId: number, mapRow: (row: AttemptHistoryRow) => T) =>
      tableSource<T, { attempts: AttemptHistoryRow[]; total: number }>()(tableContracts.attemptHistory, {
        path: { training_item_id: trainingItemId },
        select: (page) => ({ items: page.attempts.map(mapRow), total: page.total }),
      }),
    getSpectateView: (trainingItemId: number, attemptId: number): Promise<AttemptSpectateView> =>
      request(`/training-items/${trainingItemId}/attempts/${attemptId}`),
  },
  dashboard: {
    get: (opts?: { trainingId?: number; runIndex?: number }): Promise<DashboardData> => {
      const p = new URLSearchParams()
      p.set('tz', Intl.DateTimeFormat().resolvedOptions().timeZone)
      if (opts?.trainingId !== undefined) p.set('trainingId', String(opts.trainingId))
      if (opts?.runIndex !== undefined) p.set('runIndex', String(opts.runIndex))
      return request(`/dashboard?${p.toString()}`)
    },
  },
  leaderboard: {
    getRuns: (opts?: { scheduleId?: number; trainingId?: number; runIndex?: number }): Promise<LeaderboardRun[]> => {
      const p = new URLSearchParams({ pageSize: '100' })
      if (opts?.trainingId !== undefined && opts.runIndex !== undefined) {
        p.set('trainingId', String(opts.trainingId))
        p.set('runIndex', String(opts.runIndex))
      } else if (opts?.scheduleId !== undefined) {
        p.append('scheduleId', 'is')
        p.append('scheduleId', String(opts.scheduleId))
      }
      return request<{ items: LeaderboardRun[] }>(`/leaderboard?${p.toString()}`).then((r) => r.items)
    },
    getWeekly: (): Promise<WeeklyLeaderboardRow[]> =>
      request<{ items: WeeklyLeaderboardRow[] }>('/leaderboard/weekly?pageSize=100').then((r) => r.items),
    listRuns: (options?: { scheduleId?: number }) =>
      tableSource<LeaderboardRun>()(tableContracts.runBoard, {
        filters: options?.scheduleId !== undefined ? { scheduleId: ['is', String(options.scheduleId)] } : undefined,
      }),
    listRunsByTraining: (trainingId: number, runIndex: number) =>
      tableSource<LeaderboardRun>()(tableContracts.runBoard, { params: { trainingId, runIndex } }),
    listWeekly: () => tableSource<WeeklyLeaderboardRow>()(tableContracts.weeklyBoard),
  },
  sources: {
    list: (): Promise<{ sources: SourceListItem[] }> => request('/sources/'),
    lichessTactics: {
      sourceRunMetadata: (): Promise<{ metadata: LichessTacticsSourceRunMetadata | null }> =>
        request('/sources/lichess-tactics/source-run-metadata'),
      items: () =>
        tableSource<LichessTactic, LichessTacticPage>()(tableContracts.lichessTacticsItems, {
          select: (page) => ({ items: page.puzzles, total: page.total }),
        }),
    },
    scrapedPositional: {
      sourceRunMetadata: (): Promise<{ metadata: ScrapedPositionalSourceRunMetadata | null }> =>
        request('/sources/scraped-positional/source-run-metadata'),
      items: () => tableSource<ScrapedPositionalPuzzle>()(tableContracts.scrapedPositionalItems),
    },
    decoys: {
      sourceRunMetadata: (): Promise<{ metadata: DecoySourceRunMetadata | null }> =>
        request('/sources/decoys/source-run-metadata'),
      items: () =>
        tableSource<DecoyItem, DecoyPage>()(tableContracts.decoyItems, {
          select: (page) => ({ items: page.puzzles, total: page.total }),
        }),
    },
  },
  users: {
    suggest: (limit = 5): Promise<SelectableUser[]> =>
      request(`/users/suggest?limit=${limit}`),
    search: (q: string, limit = 10): Promise<SelectableUser[]> =>
      request(`/users/search?q=${encodeURIComponent(q)}&limit=${limit}`),
    getByIds: (ids: number[]): Promise<SelectableUser[]> =>
      ids.length === 0 ? Promise.resolve([]) : request(`/users/by-ids?ids=${ids.join(',')}`),
  },
  attempts: {
    complete: (
      runId: number,
      runTrainingItemId: number,
      attemptId: number,
      uciMoves: string[],
      clientTimeSpentMs: number,
    ): Promise<CompleteAttemptResult> => {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone
      return request(
        `/runs/${runId}/training-items/${runTrainingItemId}/attempts/${attemptId}/complete?tz=${encodeURIComponent(tz)}`,
        { method: 'POST', body: JSON.stringify({ uciMoves, clientTimeSpentMs }) },
      )
    },
    appendVariation: (
      runId: number,
      runTrainingItemId: number,
      attemptId: number,
      uciMoves: string[],
    ): Promise<void> =>
      request(
        `/runs/${runId}/training-items/${runTrainingItemId}/attempts/${attemptId}/variations`,
        { method: 'POST', body: JSON.stringify({ uciMoves }) },
      ),
  },
  admin: {
    users: () => tableSource<AdminUser>()(tableContracts.adminUsers),
    waitlist: () => tableSource<AdminWaitlistEntry>()(tableContracts.adminWaitlist),
    whitelist: () => tableSource<AdminWhitelistEntry>()(tableContracts.adminWhitelist),
    addWhitelist: (lichessUsername: string): Promise<AdminWhitelistEntry> =>
      request('/admin/whitelist', { method: 'POST', body: JSON.stringify({ lichessUsername }) }),
    deleteWhitelist: (username: string): Promise<void> =>
      request(`/admin/whitelist/${encodeURIComponent(username)}`, { method: 'DELETE' }),
    deleteWaitlist: (username: string): Promise<void> =>
      request(`/admin/waitlist/${encodeURIComponent(username)}`, { method: 'DELETE' }),
    lichessPlayerSearch: (term: string): Promise<{ result: { id: string; name: string }[] }> =>
      request(`/admin/lichess/player-search?term=${encodeURIComponent(term)}`),
    stats: (): Promise<AdminStats> =>
      request('/admin/stats'),
  },
}
