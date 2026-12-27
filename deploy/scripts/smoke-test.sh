#!/usr/bin/env bash
set -euo pipefail

usage() {
  echo "usage: smoke-test.sh <base-url> [curl option ...]" >&2
  exit 2
}

[ "$#" -ge 1 ] || usage
base_url="${1%/}"
shift

read -ra paths <<< "${SMOKE_PATHS:-/ /app /api/auth/ping}"
attempts="${SMOKE_ATTEMPTS:-12}"
delay="${SMOKE_DELAY:-5}"

failed=0
for path in "${paths[@]}"; do
  code=000
  for _ in $(seq 1 "$attempts"); do
    code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 10 "$@" "${base_url}${path}" || true)
    case "$code" in 2??) break ;; esac
    sleep "$delay"
  done
  echo "smoke ${base_url}${path}: ${code}"
  case "$code" in
    2??) ;;
    *)
      echo "smoke ${base_url}${path} returned ${code} after $((attempts * delay)) s" >&2
      failed=1
      ;;
  esac
done

exit "$failed"
