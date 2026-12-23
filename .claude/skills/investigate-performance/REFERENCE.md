# Performance Investigation — Reference

## Production constraints

Read `deploy/README.md` → **Services** and **Monitoring** sections before drawing conclusions. Key things that affect how you interpret latency numbers are documented there: instance type, Gunicorn worker/thread counts, Sentry sample rate, and the scaling path thresholds.

## Transaction → file mapping

| Transaction prefix | Route file | Service file |
| --- | --- | --- |
| `dashboard.*` | `app/routes/dashboard.py` | `app/services/dashboard.py` |
| `leaderboard.*` | `app/routes/leaderboard.py` | `app/services/leaderboard.py` |
| `runs.*` | `app/routes/runs.py` | `app/services/run.py` |
| `training.*` | `app/routes/training.py` | `app/services/training.py` |
| `training_items.*` | `app/routes/training_items.py` | `app/services/training.py` |
| `auth.*` | `app/routes/auth.py` | `app/services/auth_service.py` |
| `users.*` | `app/routes/users.py` | — |

## Unavailable tools

**`pg_stat_statements` is not enabled.** It would provide 100% query coverage with accumulated call counts, mean/max execution times, and normalised query fingerprints — more complete than Sentry's 10% sample. It was not enabled because it requires a Postgres restart and adds a small but non-zero CPU overhead on the t3.micro.

If during an investigation you reach a point where Sentry spans + `db-explain` are insufficient to identify the root cause, say so explicitly in your report. The team can evaluate whether enabling `pg_stat_statements` is worth it for that specific investigation.

## Known accepted slowness

These have been investigated and deliberately left as-is. Don't re-flag them as new findings — note the current numbers and whether they've improved or regressed since the last investigation.

| Endpoint | Root cause | Why accepted | Next step if it regresses |
| --- | --- | --- | --- |
| `dashboard.get_dashboard` | Bundles leaderboard via `run_stats` CTE in `leaderboard.py:get_run_board()`. Before #428 the CTE joined every `run_training_items` row (≈28k) and only then semi-joined down to the target runs (≈5k), with 5 `training_attempts` probes per row; p95 3.9 s, max 5.7 s, driven by cold-cache reads of `lichess_tactics` for `avg_rating`. #428 starts the CTE from `target_run_ids` and folds the attempt probes into one `LATERAL` aggregate: warm 260–350 ms → 45–58 ms on the heaviest schedule (242k → 52k buffers). | Splitting into a separate request causes layout shift (leaderboard depends on `trainingId`/`runIndex` from the dashboard response, so fetches are inherently sequential). Remaining cost is cold-cache reads: prod Postgres has 192 MB `shared_buffers` and large catalogue tables (`lichess_tactics`, `lichess_tactic_theme_links`, `source_games`) evict training pages. Note that `make -C deploy db-tunnel-start`/`db-tunnel-stop` recreate the prod `db` container, so every tunnel session restarts Postgres with a cold cache — expect a slow first dashboard load right after. | Persist per-run stats (or cache leaderboard per `(schedule_id, run_index)`, invalidated on `complete_attempt`) to remove the per-item work entirely |

## Frontend telemetry (issue #511)

What the frontend sends to Sentry (`frontend/src/lib/sentry.ts`, `frontend/src/features/board/useBoardReadySpan.ts`):

| Data point | Where to find it | Notes |
| --- | --- | --- |
| Route-named transactions | `transaction` on `span.op:pageload` and `span.op:navigation` | Named by TanStack route pattern (for example `/app/runs/$runId/...`) instead of the old bare `Pageload` / `Navigation`. Data from before #511 still uses the old names. |
| Trace sampling | 100% of frontend traces | Was 10%. Counts are real, not extrapolated, from the release that shipped #511. Older data is 10% sampled, so multiply by 10. Because the browser propagates its sampling decision to the backend, backend `http.server` traces that start in the browser are also sampled at 100% from that release on (backend `traces_sample_rate` is still 0.1 for requests with no browser parent). Backend counts therefore jump about 10x at the #511 release and can't be compared with earlier counts without adjusting. |
| Core Web Vitals | Separate spans: `span.op:ui.webvital.lcp` (`browser.web_vital.lcp.value`, element in `span.description`), `span.op:ui.webvital.cls` (`browser.web_vital.cls.value`), and INP on interaction spans such as `span.op:ui.interaction.click` (`browser.web_vital.inp.value`) | Verified in production on v0.9.20. They are not attributes on the `pageload` span, so averaging them there returns null. Client-side navigations get their own small LCP values (tens to hundreds of ms); the full cold-load LCP is on the initial page load transaction (1.4 s in the first sample). FCP and TTFB on `pageload` were not populated in the first sample, so treat them as unverified. Check `count()` before trusting any average. |
| `release` | `release` field on any frontend span | Set from the deploy tag (`VITE_SENTRY_RELEASE`, for example `v0.9.17`). It was null on all frontend spans before #511, so before/after comparisons across the #511 release must use dates. |
| `board.ready` span | `span.description:board.ready`, `span.op:ui.board.ready` | Starts when the board page mounts (or the training item changes) and ends one animation frame after the board shows content for the current training item (not the skeleton, and not the previous item's overview still being shown during a transition). Attributes: `board.mode` (the board mode when it became ready) and `board.ready.abandoned` (true if the user left before it was ready). Filter durations with `tags[board.ready.abandoned,boolean]:false`; plain `board.ready.abandoned` is rejected by the query validator. Abandoned spans usually never arrive, because they end after their parent transaction has finished.|

### Frontend bundle and loading (issue #517)

The app is split by route with TanStack Router lazy routes (`lazyRouteComponent` in `frontend/src/router.tsx`). Login, onboarding, waitlist, the app shell and the dashboard stay in the entry; everything else loads on navigation. The dashboard charts (`AccuracyChart`, `TrainingProgressCard`) are `React.lazy`. Piece set SVGs are no longer inlined into the JS (`assetsInlineLimit` in `frontend/vite.config.ts`), so only the files for the chosen set are fetched.

| Measure | Before (v0.9.20) | After |
| --- | --- | --- |
| Startup JS (entry plus statically imported chunks), decoded | about 2,182 kB | about 1,133 kB |
| Startup JS, gzip | about 627 kB | about 366 kB |

Measured on local production builds: the decoded size is the sum of the entry and the `modulepreload` chunks in `dist/index.html`, and a real-browser check of the login page matched it (36 script files, 1,133 kB decoded, 366 kB transferred, no admin, chart or board chunks).

Sounds: `/sounds/*` is served with `Cache-Control: public, max-age=604800`, and `useBoardSounds` keeps decoded buffers per theme at module level, so a theme's three files are fetched once per page session instead of once per puzzle. Expect `GET /sounds/...` `http.client` spans to appear once per theme per session.

Chunk failures: after a deploy, an open tab can request a lazy chunk that no longer exists. `registerChunkErrorReload` reloads the page once (at most once every 10 seconds) on Vite's `vite:preloadError` event.

Useful queries:
- Script weight by release: `span.op:resource.script`, fields `release`, `span.description`, `p75(http.response_transfer_size)`, `count()`.
- Lazy chunk load time: `span.op:resource.script span.description:*Page-*`, fields `span.description`, `p75(span.duration)`.
- Sound requests per session: `span.op:http.client span.description:*sounds*`, fields `span.description`, `count()`.

Not captured: Session Replay, custom spans for move submit, continue run or dashboard readiness (the `http.client` spans and INP cover them), dashboards and alerts.

## Interpreting frontend signals

**Web vitals** (from `span.op:pageload` with `measurements.*`):

| Signal | High value points to |
| --- | --- |
| LCP (Largest Contentful Paint) | Bundle size, blocking resource load, or slow API fetch |
| TTFB (Time to First Byte) | Server processing time — corroborates backend P95 |
| FCP (First Contentful Paint) | JS parse/execute time or render-blocking resources |
| CLS (Cumulative Layout Shift) | Images without explicit dimensions, late-loading content |

High LCP with a fast backend → frontend bundle or resource issue, not the API. High TTFB alongside a slow backend → both are slow for the same root cause.

**`http.client` vs `http.server` gap**: the difference is network round-trip time. Sequential `http.client` spans within a single pageload trace (visible via distributed tracing) indicate waterfall fetches — the frontend waits for one response before starting the next. Parallelising them reduces P95 to `max(a, b)` instead of `a + b`.

## Interpreting EXPLAIN output

- **Sequential scan on a large table**: likely a missing index. Confirm with `db-index-stats` — high `seq_scan` with low `idx_scan` for that table.
- **Actual rows >> estimated rows**: planner misestimate, often from stale statistics (`ANALYZE <table>`) or a skewed data distribution.
- **High shared block reads vs hits**: data fetched from disk rather than memory — expected for infrequent queries, a concern for hot paths.

## Known patterns to look for

- **Bundled sub-requests**: a service calling another heavy service inline. If the frontend could fetch them in parallel, decoupling reduces P95 to `max(a, b)` instead of `a + b`.
- **Repeated context loading**: multiple functions each re-fetching the same rows the caller already loaded.
- **LATERAL joins with correlated subqueries**: powerful but can scan large tables per row if not indexed.
- **`COUNT(*)` with `EXISTS` subqueries**: common in status checks; can often be replaced with a single aggregating query.
