FRONTEND_DIR="$CLAUDE_PROJECT_DIR/frontend"

hook_input_field() {
  node -e '
    let raw = ""
    process.stdin.on("data", (chunk) => { raw += chunk })
    process.stdin.on("end", () => {
      let value = JSON.parse(raw)
      for (const key of process.argv[1].split(".")) value = value?.[key]
      process.stdout.write(value === undefined || value === null ? "" : String(value))
    })
  ' "$1" <<<"$HOOK_INPUT"
}

use_frontend_node() {
  cd "$FRONTEND_DIR" || exit 0
  if [ -s "$HOME/.nvm/nvm.sh" ]; then
    . "$HOME/.nvm/nvm.sh" >/dev/null
    nvm use >/dev/null 2>&1 || true
  fi
}
