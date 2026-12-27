# Post-release checks

A post-release check is a GitHub issue, labelled `post-release-check`, that says in advance how we will know whether a merged change did what it should in production, and then records the answer. It covers any measurable check: latency and web vitals, error rates, jobs and backups that must keep running, infra alarms that must not fire.

The skill is `.claude/skills/post-release-check/`. The issue form is `.github/ISSUE_TEMPLATE/post-release-check.yml`.

## Lifecycle

1. **Review.** The PR template has a `Post-release check:` line. The author writes `none` or what to measure, so the decision is made at review time.
2. **Merge.** `/post-release-check create <PR>` files the issue: hypothesis, checks, baselines, thresholds. Status `waiting for release`.
3. **Release.** The weekly `/post-release-check check` run finds the first release that contains the merge commit, fills in the tag, deploy time and check-by date (deploy + 7 days by default). Status `waiting for data`.
4. **Due.** On or after the check-by date, the next run measures the window after the deploy and posts a verdict comment. Status `verdict posted`.
5. **Act.** The maintainer acts on the verdict:
   - **pass**: close as completed.
   - **fail**: open a regular issue with the numbers, then close the check.
   - **inconclusive** (too little data): the run extends the check-by once by a week. If it is still inconclusive, close as not planned.

```text
waiting for release → waiting for data → due → verdict posted
                            ↑                       │
                            └── inconclusive, once ─┘
```

## Rules

- **One open check per area.** Each issue names an Area. A newer check on the same area supersedes the older one: the older one is closed as not planned with a link, and the newer one lists it under Supersedes.
- **Baseline is captured at creation.** The window ends at merge time and is written into the issue with its exact dates and n. It is never recomputed later, and never mixes releases.
- **Thresholds are set up front.** Every row has a pass threshold and a minimum n before any after-data exists. They are not changed when the verdict is due.
- **Same exclusions on both sides.** Artefacts (e.g. pageloads capped at 30000 ms) are excluded in the query, so baseline and after windows use the same filter.
- **Expiry.** A check gets one extension. After that, too little data means close as not planned, not another wait.
- **The run posts verdicts only.** The scheduled `check` run edits the Status, Released in and Check by fields and posts comments. It never closes, reopens or opens issues; the maintainer does that.
- **Confounders are listed.** The verdict names the other PRs in the same release, so a pass or fail is not credited to the wrong change.
