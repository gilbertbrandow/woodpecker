#!/usr/bin/env bash
HOOK_INPUT="$(cat)"
. "$CLAUDE_PROJECT_DIR/.claude/hooks/frontend-env.sh"

file="$(hook_input_field tool_input.file_path)"
case "$file" in
  "$FRONTEND_DIR"/*.ts | "$FRONTEND_DIR"/*.tsx | "$FRONTEND_DIR"/*.js) ;;
  *) exit 0 ;;
esac
[ -f "$file" ] || exit 0
case "$file" in "$FRONTEND_DIR"/node_modules/* | "$FRONTEND_DIR"/dist/*) exit 0 ;; esac

use_frontend_node
if ! output="$(npx --no-install eslint --max-warnings 0 "$file" 2>&1)"; then
  {
    echo "ESLint failed for ${file#"$CLAUDE_PROJECT_DIR"/}. Fix the code, not the rule; a suppression needs a reason and some rules cannot be disabled (see frontend/AGENTS.md)."
    echo "$output"
  } >&2
  exit 2
fi
exit 0
