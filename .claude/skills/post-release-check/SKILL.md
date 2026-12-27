---
name: post-release-check
description: File and run post-release check issues for the Woodpecker project. `create <PR>` files a `post-release-check` issue with Sentry baselines when a PR merges; `check` fills in the release for waiting checks and posts a pass / fail / inconclusive verdict on due ones. Use when a PR merges whose description names a post-release check, when the user asks to measure whether a release worked, or on the weekly scheduled run.
---

# Post-release check

Lifecycle and rules: [docs/agents/post-release-checks.md](../../../docs/agents/post-release-checks.md). Issue body and comment formats: [REFERENCE.md](REFERENCE.md).

- **Sentry**: org `woodpecker-n0`, region `https://de.sentry.io`, always `environment:production`.
- **Queries**: reuse the named queries in `.claude/skills/investigate-performance/SKILL.md`. Sentry tools only take a relative `period`, so pin an absolute window in the query: `timestamp:>=2026-12-19T22:00:00 timestamp:<2026-12-26T22:00:00`, with a `period` long enough to cover it.
- **Label**: `post-release-check`.

## `create <PR>`

Run when the PR merges. It files one issue, or none.

1. `gh pr view <PR> --json number,title,body,mergedAt,mergeCommit,closingIssuesReferences,files`. Read the linked issue too. If the PR's `Post-release check:` line says `none` and nothing in the diff changes a measurable production behaviour, stop and say so.
2. Pick the **area** (one short name, e.g. `frontend load time`, `backup job`, `solve API errors`) and the checks. Any measurable signal counts: latency, web vitals, error or issue counts, a job or backup that must keep running, an infra alarm that must not fire. Prefer two to five checks that the hypothesis actually predicts.
3. For each check get the **baseline** for the 7 days ending at `mergedAt` (shorter if the signal is new, longer if n is too low). Record value, exact window and n. Apply artefact exclusions in the query itself, e.g. `span.duration:<30000` on pageloads.
4. Set a **pass threshold** and a **minimum n** for each row now. Typical: "lower and n ≥ 20" for a targeted improvement, "not more than 10% worse" for a guardrail, "zero events" for an alarm or error.
5. `gh issue list --label post-release-check --state open --json number,title,body`. An open check whose Area matches is superseded.
6. File the new issue with the REFERENCE.md body, title `Post-release check: <area> after #<PR>`, label `post-release-check`, Status `waiting for release`, Supersedes set.
7. Close the superseded one: `gh issue close <old> --reason "not planned" --comment "Superseded by #<new>."`
8. Report the new issue link, the baselines and anything you could not measure.

## `check`

Run weekly on every open `post-release-check` issue. **Post comments and edit the Status / Released in / Check by fields only. Never close, reopen or open issues.**

1. `git fetch --tags origin` and `gh issue list --label post-release-check --state open --json number,title,body,comments`.
2. **waiting for release**: find the merge commit (`gh pr view <PR> --json mergeCommit`), then the first tag containing it: `git tag --contains <sha> --sort=creatordate | head -1`. Confirm it is a published release (`gh release view <tag> --json publishedAt,isDraft`) and get the deploy time from the successful deploy run: `gh run list --workflow deploy.yml --json headBranch,conclusion,updatedAt --limit 20` where `headBranch` is the tag. Fill in `Released in` (tag + deploy time UTC), `Check by` (deploy date + 7 days unless the issue says otherwise) and set Status `waiting for data`. If no release contains it yet, leave it.
3. **waiting for data**, check-by not reached: leave it. Once today ≥ check-by, set Status `due` and go on.
4. **due**: run every row's query for the window from the deploy time to now, with the same exclusions as the baseline. List the other PRs in the same release as confounders: `git log <previous-tag>..<tag> --merges --oneline`.
5. Post the verdict comment from REFERENCE.md and set Status `verdict posted`:
   - **pass**: every row meets its threshold with n ≥ minimum → user closes as completed.
   - **fail**: a row misses its threshold with n ≥ minimum → user opens a regular issue with the numbers, then closes this one.
   - **inconclusive**: any row below minimum n → if no earlier verdict extended it, extend once: move `Check by` a week later, say so in the comment and set Status back to `waiting for data`. If it was already extended, recommend closing as not planned.
6. Report one line per issue: number, status change, verdict.
