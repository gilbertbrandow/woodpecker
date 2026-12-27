# GitHub Actions guide

The workflows here hold production SSH keys, the GHCR token and database secrets. Treat every change to `.github/workflows/` and `.github/dependabot.yml` as security-sensitive code.

## The "Workflow lint" check

`.github/workflows/workflow-lint.yml` runs on every pull request to `main`, with no path filter, so the check is never skipped. It runs:

- **actionlint** over every workflow: syntax, expressions, `needs:`, and shellcheck on `run:` blocks (shellcheck comes from the runner image).
- **zizmor** over the whole repository, which covers every workflow and `dependabot.yml`, with the job's read-only `GITHUB_TOKEN` for its online audits (impostor commits, known-vulnerable actions, ref and version-comment mismatches).

Any finding from either tool fails the job. zizmor exit code 1 means a GitHub API error, not a finding, and is retried up to three times.

Both tools are pinned release binaries, verified against SHA-256 values in the workflow's `env:` and not against a checksums file from the release itself. To bump one, change the version and take the checksum from a downloaded asset you have verified: actionlint publishes `actionlint_<version>_checksums.txt`, and GitHub shows a `sha256:` digest for each zizmor release asset (`gh api repos/zizmorcore/zizmor/releases/tags/v<version> --jq '.assets[] | "\(.digest) \(.name)"'`).

### Running it locally

Download the same versions for your platform from the actionlint and zizmor releases pages, then from the repo root:

```bash
actionlint
```

```bash
GH_TOKEN=$(gh auth token) zizmor .
```

Install shellcheck too, or actionlint skips the `run:` checks.

## Rules

### Pin every action to a commit SHA

```yaml
- uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
```

- 40-character commit SHA, then `# vX.Y.Z`, the exact release tag that SHA belongs to. Never a branch, a floating major (`@v7`) or a tag.
- Resolve the SHA from the tag, peeling annotated tags to the commit: `git ls-remote --tags https://github.com/<owner>/<repo> 'v7.0.1*'` (use the `^{}` line when there is one). zizmor checks that the SHA exists in that repository and matches the comment.
- Local actions (`uses: ./…`) are exempt.

Dependabot's `github-actions` ecosystem in `dependabot.yml` keeps these up to date. When a newer release exists, it opens a PR that replaces the SHA and rewrites the `# vX.Y.Z` comment to the new tag, because the comment names the version the SHA was pinned at. Keep the comment to the bare tag so it stays in step.

### Never expand event or input data in `run:`

Pass values through `env:` and read them as quoted shell variables:

```yaml
- env:
    RELEASE_TAG: ${{ github.event.release.tag_name }}
  run: echo "value=${RELEASE_TAG}" >> "$GITHUB_OUTPUT"
```

This applies to `github.event.*`, `inputs.*`, step outputs and anything else that is not a constant.

### Least-privilege permissions

- Every workflow sets a top-level `permissions:`, either `{}` or `contents: read`.
- A job widens it only as far as it needs: `pull-requests: write` to comment, `security-events: write` to upload SARIF, `packages: write` to push images, `id-token: write` for OIDC, `contents: write` only for a job that pushes commits.
- A job-level `permissions:` replaces the top-level one, so repeat `contents: read` when the job also checks out code.

### No persisted checkout credentials

Every `actions/checkout` sets `persist-credentials: false`. A job that pushes with the checkout token sets `persist-credentials: true` with an inline suppression explaining why (see `dependabot-lockfile.yml`).

### Pin service-container images by digest

```yaml
image: postgres:16@sha256:<index digest>
```

Dependabot does not update `services:` images, so the workflow says so in a comment. Keep the tag in step with `docker-compose.yml` by hand, and take the multi-arch index digest from `docker buildx imagetools inspect postgres:16`.

### Dependabot cooldown

Every `updates` entry in `dependabot.yml` sets `cooldown: default-days: 7`, so a version update waits a week after its release and a compromised or yanked release has time to be pulled first. Security updates ignore the cooldown and still open at once. zizmor's `dependabot-cooldown` audit in Workflow lint fails on an entry with no cooldown or one under 7 days, so a new ecosystem entry needs the block too. Never suppress that audit.

## Dependency review

`dependency-review.yml` runs `actions/dependency-review-action` on every PR with the policy in `dependency-review-config.yml`. It covers npm and pip (GitHub's dependency graph reads `uv.lock` and `package-lock.json`), runtime and development scopes alike, and only the dependencies a PR changes. It fails on:

- an advisory of moderate severity or higher;
- a package in `deny-packages`: packages removed on purpose that must not come back, such as `berserk`, `python-chess`, `psycopg2`, `flask-sqlalchemy` and `flask-migrate`;
- a license outside `allow-licenses`, which lists permissive SPDX licenses only;
- a package with no detected or no valid SPDX license, through the workflow's own step, since the action only warns about those.

Copyleft, non-commercial and source-available licenses always need an explicit decision: never widen `allow-licenses` for them. A vetted package goes in `allow-dependencies-licenses` (versionless, so routine bumps pass) and gets a row here. Re-vet it if it changes its license.

| Package | License | Why it is accepted |
| --- | --- | --- |
| `pkg:pypi/chess` | GPL-3.0-or-later | Core of the backend's move validation. Licensing is deliberately deferred until the project charges; this exemption is a placeholder for that decision, not the decision. |
| `pkg:npm/@lichess-org/chessground` | GPL-3.0-or-later | The board UI, shipped in the frontend bundle. Same deferred licensing decision as `chess`. |
| `pkg:pypi/psycopg`, `pkg:pypi/psycopg-binary` | LGPL-3.0-only | The PostgreSQL driver, installed unmodified from PyPI as its own package and replaceable, which meets the LGPL's relinking terms. |
| `pkg:pypi/typing-extensions` | PSF-2.0 | The dependency graph reports `Python-2.0.1`, the same PSF license family as the allowed `PSF-2.0` and `Python-2.0`. |
| `pkg:pypi/woodpecker-backend` | none | This repository's own backend project in `uv.lock`, not a third-party package. |
| `pkg:npm/uri-js` | BSD-2-Clause AND BSD-2-Clause-Views | Both are permissive BSD-2 variants; transitive build-time dependency. |
| `pkg:npm/caniuse-lite` | CC-BY-4.0 | Browser-support data read at build time by browserslist; attribution only, not in the shipped bundle. |
| `pkg:npm/sentry` | FSL-1.1-Apache-2.0 | The Sentry CLI, pulled in by `@sentry/vite-plugin` to upload source maps at build time. Source-available, with a non-compete clause that does not affect this use; it becomes Apache-2.0 two years after each release. |

## Suppressing a finding

Fix the finding unless it is a deliberate, accepted risk. When it is, suppress it inline on the line zizmor reports, with the rule and a reason a reviewer can check:

```yaml
persist-credentials: true # zizmor: ignore[artipacked] the last step pushes the regenerated lockfile with this checkout's token
```

- One rule per comment, always with a reason. A reason can point at the issue that removes the suppression.
- No `zizmor.yml`, no config-level disables, no `--persona` or severity flags in the workflow to hide findings.
- actionlint findings are fixed, not suppressed.
