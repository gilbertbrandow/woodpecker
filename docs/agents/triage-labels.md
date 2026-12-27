# Triage Labels

The skills speak in terms of five canonical triage roles. This file maps those roles to the actual label strings used in this repo.

| Canonical role    | Label in this repo | Meaning                                  |
| ----------------- | ------------------ | ---------------------------------------- |
| `needs-triage`    | `needs-triage`     | Maintainer needs to evaluate this issue  |
| `needs-info`      | `question`         | Waiting on reporter for more information |
| `ready-for-agent` | `ready-for-agent`  | Fully specified, ready for an AFK agent  |
| `ready-for-human` | `ready-for-human`  | Requires human implementation            |
| `wontfix`         | `wontfix`          | Will not be actioned                     |

When a skill mentions a role (e.g. "apply the AFK-ready triage label"), use the label string in the right-hand column.

`needs-info` maps to `question` because that label already existed in the repo before this workflow was adopted.

## Other workflow labels

| Label | Meaning |
| ----- | ------- |
| `post-release-check` | Measures a merged change in production after release. Not a triage role; see `docs/agents/post-release-checks.md`. |
