# Post-release check formats

`gh issue create` does not use the issue form, so the body must repeat its headings in this order. `check` finds fields by these headings.

## Issue body

```md
### Status

waiting for release

### Trigger

PR #517, issue #516

### Area

frontend load time

### Released in

_pending_

### Hypothesis

Splitting the board into a lazy chunk lowers `/` LCP p75 because the landing page no longer downloads chess code.

### Checks

| Metric | Query / source | Baseline (value, window, n) | Pass threshold | Minimum n |
| ------ | -------------- | --------------------------- | -------------- | --------- |
| `/` LCP p75 | investigate-performance → web vitals per route, `transaction:/` | 2.8 s, 2026-12-19 22:00 → 12-26 22:00 UTC, n=143 | lower | 20 |
| `/app/solve-flow/runs/$runId/solve` LCP p75 | same | 1.4 s, same window, n=852 | not more than 10% worse | 20 |
| `vite:preloadError` events | `search_errors`, `message:"vite:preloadError"` | 0, same window | 0 | — |
| `cpu-credit-low` alarm | CloudWatch alarm history | not fired, same window | not fired | — |

### Check by

_pending_

### Supersedes

#438

### Verdict

_To be posted on the check-by date._
```

`Released in` once filled: `v0.10.1, deployed 2026-12-27 00:25 UTC`. `Check by`: `2027-01-03`.

## Verdict comment

```md
**Verdict: pass | fail | inconclusive**

Window: 2026-12-27 00:25 UTC (v0.10.1 deploy) → 2027-01-03 09:00 UTC. Same exclusions as the baseline.

| Metric | Baseline | After (n) | Threshold | Result |
| ------ | -------- | --------- | --------- | ------ |
| `/` LCP p75 | 2.8 s | 2.1 s (n=61) | lower | pass |
| ... | | | | |

Other PRs in v0.10.1: #519, #521. #521 also touches the landing page.

**What to do:** close this issue as completed.
```

The last line is one of:

- pass: `close this issue as completed.`
- fail: `open a regular issue with the numbers above, then close this one.`
- inconclusive, first time: `check by moved to <date>; no action needed now.`
- inconclusive, already extended: `close this issue as not planned.`
