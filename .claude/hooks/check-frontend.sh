#!/usr/bin/env bash
HOOK_INPUT="$(cat)"
. "$CLAUDE_PROJECT_DIR/.claude/hooks/frontend-env.sh"

[ "$(hook_input_field stop_hook_active)" = "true" ] && exit 0

changed="$(
  {
    git -C "$CLAUDE_PROJECT_DIR" diff --name-only HEAD -- frontend
    git -C "$CLAUDE_PROJECT_DIR" ls-files --others --exclude-standard -- frontend
  } | grep -E '\.(ts|tsx|js)$' | sort -u
)"
[ -z "$changed" ] && exit 0

files=()
while IFS= read -r path; do
  [ -f "$CLAUDE_PROJECT_DIR/$path" ] && files+=("${path#frontend/}")
done <<<"$changed"
[ "${#files[@]}" -eq 0 ] && exit 0

use_frontend_node
failures=""
if ! typecheck="$(npm run -s typecheck 2>&1)"; then
  failures+=$'Typecheck failed:\n'"$typecheck"$'\n'
fi
if ! lint="$(npx --no-install eslint --max-warnings 0 "${files[@]}" 2>&1)"; then
  failures+=$'ESLint failed on changed files:\n'"$lint"$'\n'
fi

if [ -n "$failures" ]; then
  {
    echo "Frontend checks fail on the changes in this working tree. Fix them before finishing (see frontend/AGENTS.md)."
    echo "$failures"
  } >&2
  exit 2
fi
exit 0
