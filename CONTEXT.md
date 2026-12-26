# Woodpecker

A chess training app that operationalises the Woodpecker Method: repeatedly solving the same fixed set of puzzles in progressively shorter cycles to build tactical pattern recognition.

## Language

**TrainingItem**:
A generic, source-agnostic record for one solvable puzzle. Carries only identity and a `source_type` tag; all puzzle content (board position, solution, metadata) lives in a source-specific companion record. The solving flow operates on TrainingItems regardless of where they came from.
_Avoid_: puzzle (overloaded with UI usage), item

**Source**:
A named external puzzle data provider. Each Source has its own Pipeline importer, a source-specific metadata table, and its own solving semantics — what counts as "correct" is defined per Source, not by the generic solving engine. Current sources: `LICHESS_TACTIC`, `SCRAPED_POSITIONAL`, `DECOY`.
_Avoid_: dataset, data source

**SourceGame**:
The chess game (played on Lichess or OTB) that a TrainingItem was extracted from. Stores game-level facts — players, ELO, event, ECO, Lichess ID, and the full UCI move sequence. Multiple TrainingItems may reference the same SourceGame. A SourceGame only exists in this system because at least one TrainingItem was sourced from it.
_Avoid_: game, game record, match

**SourceGame Prelude**:
The slice of a SourceGame's UCI move sequence from game start up to (but not including) the opponent's first automatic move in the SolveContract. Shown in the board panel to contextualise the puzzle within its originating game. Derived at serve time from `SourceGame.moves` by slicing at the ply encoded in the puzzle's enriched FEN. For Lichess Tactics and Scraped Positionals the FEN is always 6-part (enriched at import time); for Decoys the `TrainingItemContent` implementation enriches a 4-part FEN using `DecoyPuzzle.move_number // 2` as the fullmove counter before deriving the prelude.
_Avoid_: pre-puzzle moves, game context, game history

**Lichess Tactic**:
A TrainingItem sourced from the Lichess tactics database. Solved by playing a full exact UCI move sequence. Overview shows the Lichess puzzle ID, themes, and opening.

**Scraped Positional**:
A TrainingItem from the `SCRAPED_POSITIONAL` source (dataset from github.com/neilgd/chess-position-analysis-results). Solved by playing a single exact correct move. The stored FEN is the position _before_ the opponent's last move (identical convention to Lichess Tactic); the opponent move is prepended at import time via Lichess API enrichment. Overview shows the internal puzzle ID linked to the Lichess game position, a PositionalDifficulty badge, and PositionalTheme badges.

**PositionalDifficulty**:
A seeded lookup record describing a difficulty tier for `SCRAPED_POSITIONAL` puzzles. Carries a numeric value (1–4), a label (e.g. "Hard"), a description, and a nullable ELO rating range (`min_rating`, `max_rating`). Displayed as a badge showing both the label and the rating range. Seeded by `positional difficulties import` before puzzle import.
_Avoid_: rating, level

**PositionalTheme**:
A categorical tag applied to a `SCRAPED_POSITIONAL` puzzle (e.g. `space`, `kingsafety`, `prophylaxis`). Seeded by `positional themes import` before puzzle import. Each theme carries a `name` (raw CSV column key), `display_name`, and `description`. A puzzle may have multiple PositionalThemes, stored via a pivot table.
_Avoid_: tag, category

**Decoy**:
A TrainingItem from the `DECOY` source. Sourced from classical OTB master games: a position (from move 20 onwards) where the engine confirms at least three moves are within 50 centipawns of the best evaluation. Solved by playing any one of those accepted moves — the only source type with a set-match (non-exact) validation rule. The stored FEN is the position before the opponent's last move, consistent with the SolveContract invariant. Each Decoy is linked to an Opening (via ECO code from the source game's PGN headers) for display and filtering. Configurable in a SourceComposition by opening (ECO hierarchy).
_Avoid_: dud tactic, decision position (pipeline-internal term only)

**Subset**:
A user-curated collection of TrainingItems, forming the fixed puzzle set for one training cycle. A Subset can draw from one or more Sources.
_Avoid_: set, puzzle set, collection

**Schedule**:
A pre-configured training plan linking a Subset to a time-based recurrence and a specific user. The configuration determines how many Runs to perform and the target accuracy and speed for each.
_Avoid_: plan, recurring session

**Training**:
A user's active engagement with one Schedule. At most one non-terminal Training (i.e. not `aborted` and not `completed`) exists per user per Schedule; multiple historical Trainings are permitted. Tracks when the user started, completed, or aborted their work through the Schedule's Runs.
_Avoid_: session, training session

**Run**:
One complete cycle through all TrainingItems in the Schedule's Subset. Belongs to a Training and is indexed within it by `run_index`. Each Run carries its own target accuracy and Target Solve Window.
_Avoid_: session, cycle

**Target Solve Window**:
An optional per-Run time range (min and max, in seconds) expressing the user's soft goal for how long each TrainingItem should take; neither bound is enforced or penalised. A min is only valid when a max is also set.
_Avoid_: solve time target, time limit, optimal span

**Break**:
The suggested rest period between two consecutive Runs in a Training. Duration is defined by `break_after_hours` on the preceding RunDefinition in the Schedule config. A Break is a planning aid — the system surfaces whether the user is within or past the expected Break window, but never blocks a new Run from starting early or late.
_Avoid_: mandatory break, enforced break, cooldown

**Training State**:
A derived, never-stored summary of where a user currently stands in their Training. Computed at query time from Run timestamps, the Schedule config, and the current wall-clock time. Possible values: `not_started`, `in_progress`, `on_break`, `break_elapsed`, `completed`, `aborted`. Carried as enriched fields on the Training list response — no separate endpoint.
_Avoid_: training status (ambiguous with Run status), training phase

**TrainingAttempt**:
A recorded solve attempt on a single TrainingItem within a Run. Captures whether the user solved it correctly and how long it took. A user may make multiple attempts on the same item in one Run.
_Avoid_: solve, attempt, move

**Pipeline**:
The standalone Python + Click CLI that imports data from external sources into the shared database. Runs independently of the Flask backend but shares SQLAlchemy models.
_Avoid_: importer, ingestion script, scraper

**SourceImportRun**:
A database record (`source_import_runs`) tracking one execution of a Pipeline import command. Both `lichess-tactics tactics import` and `scraped-positional puzzles import` create one; openings and themes imports leave no run trace. The `SOURCE_GAME_BACKFILL` source type creates a SourceImportRun to track the one-time job that populates `SourceGame.moves` for TrainingItems imported before SourceGame enrichment was added to the importers.
_Avoid_: import run, pipeline run, pipeline execution

**Theme**:
A categorical tag applied to Lichess tactics (e.g. `fork`, `pin`, `skewer`). Seeded by the `lichess-tactics themes import` Pipeline command, which must run before tactic import.
_Avoid_: tag, category, topic

**ThemeCategory**:
The semantic classification of a Theme, indicating its training utility. Values: `PATTERN` (genuine transferable tactical pattern — e.g. fork, pin, back rank mate), `MECHANICAL` (forced/goal-defined outcome with no pattern to learn — e.g. mateIn3), `META` (game-context label unrelated to the position — e.g. masterVsMaster, middlegame), `NOISE` (no training signal — e.g. eval-threshold labels like advantage, puzzle-length descriptors like long). Applies to Lichess Tactic Themes only; Scraped Positional Themes are all genuine patterns and carry no category.
_Avoid_: theme type, theme class

**Theme Weight**:
A per-Theme preference in a Lichess Tactic Source config that biases how likely puzzles carrying that Theme are to be sampled during Fill. Intermediate weights are soft preferences. The two endpoints are strict: an **Excluded Theme** (minimum weight) makes every puzzle carrying it ineligible; a **Required Theme** (maximum weight) restricts eligibility to puzzles carrying at least one of the Required Themes (OR, not AND). Excluded Themes win over Required Themes when a puzzle carries both.
_Avoid_: theme filter (for intermediate weights), theme priority

**ECO code**:
A standardized encyclopedia code identifying a chess opening by its initial move sequence (e.g. `A00`, `D30`). Used by the `openings` Pipeline source.
_Avoid_: opening code

**SourceComposition**:
The breakdown of how a Subset is filled, expressed as integer percentages across Sources and SubsetRefs that always sum to 100. Stored as part of the Subset config under a `sources` key (for Source entries) and a `subsetRefs` key (for SubsetRef entries). Determines how many TrainingItems are drawn from each Source or SubsetRef during sampling. Percentages are hard caps — if an entry's eligible pool is smaller than its allocation, that entry fills what it can and the shortfall is reported to the user rather than redistributed.
_Avoid_: source split, source ratio, source weights

**SubsetRef**:
An entry in the SourceComposition that draws TrainingItems from an existing locked Subset rather than from an external Source. Carries a `subsetId`, a percentage of the total allocation, and an optional `excludeSources` list of source types to skip when sampling from the referenced Subset (opt-out; omitting the field means all source types in the referenced Subset are eligible). SubsetRefs and Sources share the same 100% allocation pool.
_Avoid_: subset reference, source subset

**ExcludedSubsets**:
A list of locked Subset IDs stored at the top level of the Subset config (`excludeSubsets: [id, ...]`). Any TrainingItem already present in any listed Subset is ineligible during sampling, regardless of which Source or SubsetRef would have produced it. Applied across all Sources and SubsetRefs during every Fill.
_Avoid_: exclusion list, blocked subsets

**Fill**:
Sampling TrainingItems into an unlocked Subset according to its config until it reaches its target puzzle count. Fill only ever adds — it never removes or replaces TrainingItems already in the Subset. A Subset's config and its TrainingItems are independent: saving a changed config leaves the existing TrainingItems untouched, so they may no longer match the config.
_Avoid_: refill, generate, regenerate

**Clear**:
Removing all TrainingItems from an unlocked Subset while keeping its config. The way to start over before a fresh Fill.
_Avoid_: reset, wipe

**Mixed-source Subset**:
A Subset whose SourceComposition references more than one Source (e.g. 60% Lichess Tactics, 40% Scraped Positional). Within a single Run a user may encounter any source type. The solving loop, overview stats, and attempt history are source-agnostic; only the TrainingItem metadata display varies.

**SolveContract**:
The source-agnostic interface between the content dispatcher and the solving engine. Contains the starting FEN and an interleaved sequence of plies (opponent and player moves alternating). Opponent plies are always exact UCI strings; player plies are either a single exact UCI move or a set of accepted UCI moves (set-match). The engine operates exclusively on SolveContracts and never branches on source type.
_Avoid_: solution contract, move sequence, puzzle contract

**SourceMetadata**:
An opaque, source-typed structure carrying display data for one TrainingItem. Tagged with `sourceType` as a discriminant. The backend passes it through to the API response without inspecting its contents. The frontend dispatches on `sourceType` in exactly one place — the overview metadata card — and is otherwise fully source-agnostic. Each Source defines its own SourceMetadata shape; rating is source-specific and lives here, not at the top level.
_Avoid_: source data, puzzle metadata, display metadata

**TrainingItemContent**:
A Python interface (ABC) implemented by each source-specific content class (one per Source). Defines the contract for producing a `TrainingItemPayload` from a source-specific DB record, including computing `analysis_url`. Distinct from the `TrainingItem` DB model, which carries only identity and a `source_type` tag — `TrainingItemContent` is the interface that produces what is needed to serve and solve a TrainingItem.
_Avoid_: TrainingItem (the DB model), SourceContent, PuzzlePayloadProvider

**TrainingItemPayload**:
The concrete, source-agnostic output of a `TrainingItemContent` implementation. Contains a `SolveContract`, a `SourceMetadata`, and five shared fields computed by every `TrainingItemContent` implementation — all at serve time, never stored:

- `analysis_url: str` — always non-null; Lichess game URL with ply anchor when `SourceGame.lichess_id` is present, Lichess analysis board URL with puzzle FEN otherwise. Canonical field name `analysisUrl` replaces per-source aliases `gameUrl` and `lichessUrl` everywhere.
- `training_url: str | None` — Lichess training re-practice URL (`https://lichess.org/training/{puzzleId}`); non-null only for `LICHESS_TACTIC`.
- `opening: dict | None` — `{ name, displayName, eco }` for the opening associated with the puzzle; null when none available.
- `game: dict | None` — serialized SourceGame header (`{ white, black, whiteTitle, blackTitle, whiteElo, blackElo, event, date, lichessId }`); null when SourceGame has no meaningful header (rare).
- `rating_display: str | None` — pre-formatted difficulty string for display: the numeric rating for `LICHESS_TACTIC`, the ELO range or label for `SCRAPED_POSITIONAL`, null for `DECOY`. Eliminates source-type branching in all frontend table and card components.

`SourceMetadata` remains opaque and carries only genuinely source-specific display data (themes, accepted moves, difficulty tiers, etc.).
_Avoid_: payload, puzzle payload, content payload

## Relationships

- A **Source** contains many **TrainingItems**
- A **Subset** selects **TrainingItems** from one or more **Sources**
- A **Schedule** links one user to one **Subset** with a training configuration
- A **Training** belongs to one **Schedule** (one Training per user per Schedule)
- A **Training** contains many **Runs**, each indexed sequentially
- A **Run** produces one **TrainingAttempt** per **TrainingItem** in the Subset
- A **Pipeline** import creates a **SourceImportRun** and populates **TrainingItems**
- A **TrainingItem** from `lichess-tactics` may carry one or more **Themes**

## Example dialogue

> **Dev:** "When a user imports a new Lichess puzzle set, do we create a Subset automatically?"
> **Domain expert:** "No — the Pipeline creates TrainingItems and a SourceImportRun. The user then builds a Subset manually by selecting from those TrainingItems."
> **Dev:** "Can a Run span multiple Subsets?"
> **Domain expert:** "No. A Run belongs to a Training, which belongs to a Schedule, which is tied to exactly one Subset. To train across multiple puzzle sets, the user composes a Subset from multiple Sources."

**UserRef**:
The canonical lightweight user shape returned by the API whenever a user is referenced from another resource (leaderboard row, subset owner, training owner, schedule creator, etc.). Always contains `{ id, displayName, avatarUrl, isPresent, countryCode }`. Distinct from `AuthUser`, which is the full shape of the currently logged-in user returned by `/auth/me`. All API responses that previously embedded user fields as flat root fields (e.g. `ownerDisplayName`, `ownerAvatarUrl`) or inconsistent nested objects must migrate to `UserRef`.
_Avoid_: UserStub, PublicUser, user object (too generic)

**Display Name**:
The sole public identity of an active user. Required (non-null) for all active users. Chosen during onboarding, prefilled with the user's Lichess username. Validated on all writes: 2–32 characters, letters/numbers/spaces/underscores/hyphens only. Lichess username is never shown publicly; Display Name is used everywhere another user is represented.
_Avoid_: nickname (prior code term, renamed), username (when referring to public display)

**User Cap**:
The configured maximum number of active users, controlled by the `MAX_USERS` environment variable. Defaults to 0 (fully closed). Existing users are never blocked by the cap. Whitelisted users bypass it.
_Avoid_: limit, max users, participant cap

**Whitelist**:
A set of Lichess usernames (stored lowercase) that are permitted to sign up regardless of the User Cap. Managed either via a deploy command (`make -C deploy whitelist-add`) or through the Admin Page by a Superadmin.
_Avoid_: allowed list, bypass list

**Waitlist**:
A separate table of Lichess users who authenticated but could not create an account because the User Cap was reached and they are not Whitelisted. Not part of the main users table. Waitlisted users may optionally provide an email address for future outreach. Insertion is idempotent by Lichess username.
_Avoid_: pending users, blocked users, queue

## Error envelope

**AppError**:
The base exception class for all domain errors that map to HTTP error responses. Carries `title` (required, user-facing heading) and `detail` (required, user-facing elaboration). The HTTP status code is a class-level attribute set by each subclass, not passed at the raise site. Subclasses: `ValidationError` (422), `ConflictError` (409), `NotFoundError` (404), `ForbiddenError` (403). Replaces bare Python builtins (`LookupError`, `PermissionError`) and the prior `ConflictError`/`ValidationError` which lacked `detail`.
_Avoid_: HttpException (collides with Werkzeug), DomainError

**Error envelope**:
The JSON shape returned for all error responses: `{"title": "...", "detail": "..."}`. Both fields are always present and non-null — no optional fields. `title` is a short heading; `detail` elaborates for the user. The HTTP status code is carried in the response header only, not repeated in the body. 500 responses use the same envelope with safe generic copy hardcoded in the handler. `meta` is reserved for a future extension to carry structured Sentry context.
_Avoid_: error body, error response (too generic)

## Dashboard

**Dashboard**:
The `/app` page, scoped to a selected Training and selected Run. Replaced the previous global leaderboard-centered page as of issue #8. The selected Training and Run are encoded as `trainingId` and `runIndex` query params. The backend resolves missing or invalid params to defaults and the frontend replaces the URL after resolution.
_Avoid_: home page, overview page

**Virtual Run**:
A placeholder Run slot shown in the dashboard run selector when the selected Training has zero Runs. Only Virtual Run 1 exists (runIndex 0); there is no backing Run record. Shows N/A for all metrics and a Start Run 1 CTA. Future not-yet-created slots beyond Run 1 are visible in the selector but disabled — they are not virtual runs.
_Avoid_: placeholder run, fake run, empty run

**Latest Touched**:
A computed sort key for a Training in the dashboard training selector. Equals the latest `Run.started_at` across all of the Training's Runs if any exist, otherwise falls back to `Training.started_at`. Used to order trainings so the most recently active one is selected by default.
_Avoid_: last active, most recent

**Run Slot**:
A position in the dashboard run selector, from index 0 to `schedule.runCount − 1`. A Run Slot backed by an existing Run is selectable; a Run Slot with no backing Run is visible but disabled. Virtual Run 1 (runIndex 0) is the one exception: when no Runs exist it is treated as selectable even though no Run record exists yet.
_Avoid_: run position, run entry

**Primary Action**:
A structured CTA descriptor returned inside the dashboard status card payload. One of `{ type: "continue_run", runId }`, `{ type: "start_run", trainingId, runIndex }`, or `null`. The backend owns the action type and its parameters; the frontend owns all button copy and styling.
_Avoid_: CTA, action button

**Status Card**:
The run-scoped card at the top of the dashboard main content area. Carries a `state` field (one of the run-scoped state values enumerated below) and an optional `primaryAction`. Distinct from `TrainingDetailStatus`, which is training-scoped and used on the Training page.

Run-scoped state values (consistent with existing `TrainingDetailState` naming where overlap exists):
`training_completed` · `training_aborted` · `run_completed` · `active_run_ahead` · `active_run_on_track` · `active_run_behind` · `active_run_overdue` · `scheduled_break` · `overdue_to_start_next_run` · `not_started`

_Avoid_: status banner, current status (ambiguous with TrainingDetailStatus)

## Overview

**Attempt Spectate**:
A mode within the TrainingItem overview panel where the board and Aggregate PGN are replaced with those of a completed TrainingAttempt that is not the user's current-run attempt. Covers two variants: (1) another user's attempt — entered by clicking that user's row when the filter is set to "all users"; badge reads "Inspecting [avatar] [DisplayName]". (2) the current user's own attempt from a different Run — entered by clicking their own row from a different run; badge reads "Inspecting your attempt from other run, go to run" where "go to run" is a link to the full overview for that run. In both variants the current user's run context (attempt history table, Next Puzzle / Retake actions) remains intact — spectating does not interrupt the current Training. Exited by clicking the user's own current-run row, or switching the filter back to "me". Access-gated: the requesting user must have at least one completed TrainingAttempt on the same TrainingItem.
_Avoid_: replay mode, watch mode, other-user view, self-spectate (internal variant — not a separate term)

**Variation** (in solving context):
A single play-through of a TrainingItem by a user. Begins from the puzzle's starting position and terminates either when all correct moves have been played (solved) or on the user's first wrong move (failed). A user may play multiple Variations within one TrainingAttempt: the first is always played in focus mode; subsequent ones are played in failed mode as the user retries. A failed Variation ends on the wrong move; a solved Variation ends on the last correct move.
_Avoid_: attempt moves, move list (as a synonym for the play-through)

**Focus Mode**:
The initial solving state for a new TrainingAttempt. The clock runs from the moment the first opponent move plays. The user plays from the puzzle's starting position. A wrong move immediately and durably concludes the attempt as `failed` — the failure is persisted before the visual board revert — then transitions to Failed Mode. A checkmate move is always treated as correct regardless of the expected move. Solving the final correct move concludes the attempt as `solved` and transitions to Overview Mode.
_Avoid_: active mode, playing mode

**Failed Mode**:
The retry state entered after the first wrong move in Focus Mode. The TrainingAttempt is already concluded as `failed`; Failed Mode is pure retry practice within the same attempt. The board sits at the exact position where the user last went wrong (the opponent's last committed move), not at the puzzle start. The user plays forward from that position. A wrong move is recorded immediately as a new failed Variation appended to the attempt, the board reverts to the point of failure, and the Aggregate PGN refreshes to show the new subvariation. Solving the final correct move transitions to Overview Mode without recording a Variation (the solved path matches the mainline). Show Hint and Show Solution are both available. There is no "Next Puzzle" action in Failed Mode; navigating away and returning redirects to Overview Mode.
_Avoid_: retry mode, practice mode

**Overview Mode**:
The read-only state reached after an attempt concludes (solved or failed) or when navigating directly to a completed attempt. Shows the Aggregate PGN, board, stats, and run progress for the selected attempt. The board and PGN auto-select the last move played by the user — the final correct player ply in the mainline for non-Decoy puzzles; the accepted move (before any continuation line) for Decoy puzzles. Available actions: Retake (creates a new TrainingAttempt), Next Puzzle (advances to the next RunTrainingItem), Show on Lichess, Attempt Spectate.
_Avoid_: review mode, solution mode

**Aggregate PGN**:
The single PGN display for a RunTrainingItem, representing the full picture of everything the user tried. The correct solution is always the mainline — for non-Decoy puzzles this is the solution from the SolveContract; for Decoy puzzles this is the accepted move the user actually solved with (falling back to the first accepted move if they never solved). Each failed Variation contributes exactly one subvariation: the single wrong move where it diverged from the mainline, annotated `??`. The correct prefix shared with the mainline is not repeated in the subvariation. For Decoy puzzles, other accepted moves not used as the mainline also appear as subvariations with a `correct` annotation, coexisting with the `??` entries in the same array. The Aggregate PGN is displayed continuously from the moment the user first fails — through failed mode and into the overview — with no change on transition. In Attempt Spectate it shows the full picture of all Variations the spectated user played.
_Avoid_: per-attempt PGN, attempt PGN

## Leaderboards

**Leaderboard Page**:
The dedicated `/app/leaderboards` page. Contains two boards — the Run Board and the Weekly Board — both scoped by an optional Schedule filter carried as a `scheduleId` query param. Visiting without a `scheduleId` shows all Schedules. The same Schedule filter applies to both boards simultaneously.
_Avoid_: leaderboard hub, stats page

**Run Board**:
A leaderboard table on the Leaderboard Page where each row represents one completed Run. Columns: position (medal icon for top 3, plain number otherwise), user, schedule (when unscoped), run index, status, start date, accuracy, avg solve time (all attempts), avg solve time when first-solved, avg solve time when failed, delta accuracy vs the previous Run in the same Training. Medal assignment tracks the active sort column — sorting by any column reassigns gold/silver/bronze. Reused on SchedulePage with a fixed `scheduleId` prop, which hides the schedule column and filter.
_Avoid_: run leaderboard, runs table

**Weekly Board**:
A leaderboard table on the Leaderboard Page where each row represents one User's aggregated performance over a rolling 7-day window ending now. Columns: position (medal icon for top 3), user, puzzles solved (default sort), avg puzzle rating (shown only for items with a numeric rating; "—" for sources without one), avg accuracy, avg solve time. Respects the same Schedule filter as the Run Board.
_Avoid_: weekly leaderboard, weekly stats

**Delta Accuracy**:
The change in accuracy percentage between a Run and the immediately preceding non-aborted Run in the same Training. Computed as `current_accuracy − previous_accuracy`, expressed in percentage points. Null when no previous Run exists. Shown on the Run Board as a signed value (e.g. +4.2% or −1.8%).
_Avoid_: accuracy improvement, accuracy change

## Admin

**Superadmin**:
A User with elevated privileges, stored as `is_superadmin: bool` on the User record (default `False`). Granted via a deploy-level CLI command; cannot be self-assigned or granted from the UI. A Superadmin has exclusive access to the Admin Page sub-pages.
_Avoid_: admin (ambiguous without the "super" qualifier in this codebase), operator (refers to the deploy-level SSH role)

**Admin Page**:
Three sub-pages under `/app/admin`, accessible only to Superadmins: Users (`/app/admin/users`), Waitlist (`/app/admin/waitlist`), and Whitelist (`/app/admin/whitelist`). Users sub-page shows `lichess_username`, `created_at`, and `last_login_at` per user. Waitlist sub-page is read-only. Whitelist sub-page supports full CRUD (add and delete entries).
_Avoid_: admin dashboard, management panel

**Last Login**:
The timestamp of a User's most recent completed Lichess OAuth callback as an existing (already-active) user. Stored as `last_login_at` (nullable) on the User record. `null` for users who have never logged back in after initial account creation. Not updated on first onboarding — only on subsequent logins.
_Avoid_: last active, last seen (both conflate login with training activity)

**Presence**:
A derived boolean indicating whether a User has made an authenticated request within the last 5 minutes. Computed from `last_seen_at` at query time — never stored. Exposed in API responses as `isPresent`. UI copy uses "online" (green dot indicator); "presence" is the domain term only.
_Avoid_: online status, active status, last seen (as a synonym — last_seen_at is the raw timestamp; Presence is the derived boolean)

**Last Seen**:
The timestamp of a User's most recent authenticated request, updated at most once per minute per user (debounced server-side). Stored as `last_seen_at` (nullable) on the User record. When null, falls back to `created_at` for display purposes. The raw input from which Presence is derived.
_Avoid_: last active (conflates with training activity), last login (conflates with OAuth)

## Flagged ambiguities

- "puzzle" appears in the UI, old docs, and issue history — resolved: use **TrainingItem** for the stored record; "puzzle" is acceptable only in user-facing UI copy.
- "cycle" is used loosely in the Woodpecker Method description — resolved: use **Run** for the software concept.
- "nickname" was the prior code-level field name for user display identity — resolved: renamed to `display_name` everywhere (DB column, model, API, frontend) as part of issue #10.

## Table Infrastructure

Every paginated list in the app uses two paired components:

**ServerDataTable** (`frontend/src/components/ServerDataTable.tsx`) — the standard React component for all server-side tables. Owns filter state, URL sync, debouncing, pagination, and async entity hydration. All filter/page state lives in the URL, enabling deep links and browser-back. Every new table with server pagination must use this component rather than building its own state.

**TableQuery** (`backend/app/table_query.py`) — the Flask-side counterpart. Parses the wire format emitted by ServerDataTable from `request.args`: `page`, `pageSize`, `q` (search), and typed filter methods (`str_filter`, `int_filter`, `date_filter`, `range_filter`, `set_filter`). `TableQuery` only parses what the endpoint's TableContract declares. All new list endpoints must use `TableQuery`.

**TableContract** — the single source of truth for what one server-paginated list endpoint supports: whether it is searchable, which filters it accepts (key, type, allowed operators, allowed values), which columns it can sort by, and its default sort. The frontend table can only offer the filters, operators and sorts its TableContract declares.
_Avoid_: filter contract, table spec, table schema

Wire format: repeated query params with an op-prefix token (`userId=is&userId=1&userId=2`). The frontend emits this automatically; the backend parses it via the filter methods. Sort is a single param: `sort=colId:asc` or `sort=colId:desc`.

**Paginator** — a dataclass (`backend/app/table_query.py`) that replaces the `page: int, page_size: int` pair in every service signature. Exposes `paginator.params` (a dict with `:page_limit` and `:page_offset` named params ready to merge into a query's params dict) and `paginator.paginate(rows, mapper)` (extracts `total` from the `total_count` window column and maps rows to dicts). All raw-SQL services must use it; ORM-based services use `paginator.page_size` and `paginator.page` in ORM calls and return directly. Routes obtain it via `q.paginator`.

**SortParam** — a dataclass (`backend/app/table_query.py`) returned by `q.sort_param(allowlist)`. The `allowlist` maps frontend column IDs to safe server-side SQL expressions (injection prevention — the column name from the request is never interpolated directly). `sort.order_by_clause()` emits a single `expr DIR NULLS LAST` fragment. Services append their own stable tiebreaker after it. Returns `None` when no sort param is present; callers fall back to their default ORDER BY.

SQL pagination standard for raw-SQL services:

```sql
SELECT ..., COUNT(*) OVER() AS total_count
FROM ...
WHERE ...
ORDER BY {order_by}, {tiebreaker}
LIMIT :page_limit OFFSET :page_offset
```

Key non-obvious constraints:

- `tableId` namespaces URL params — required when two `ServerDataTable` instances share a page; `false` disables URL sync for embedded/picker tables.
- Filter specs passed to `ServerDataTable` are frozen at mount and must be stable references.
- `instanceKey` forces a re-fetch when a parent prop (e.g. `scheduleId`) changes without the component unmounting.
- Search is always the `q` param — never `search`. Rename when migrating existing endpoints.
- `ServerDataTable` owns sort state (initialized from URL `?sort=` param, falling back to `initialSorting`). It passes `serverSorting={{ sorting, onSortingChange }}` to `DataTable`, which sets `manualSorting: true` and defers sort state to the caller. Sort changes trigger re-fetches via the fetch effect dependency.
- `COUNT(*) OVER()` in PostgreSQL is computed before `LIMIT`/`OFFSET`, so the window total is always the full matching count regardless of the page slice.
