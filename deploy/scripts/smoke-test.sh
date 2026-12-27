#!/usr/bin/env bash
set -euo pipefail

usage() {
  echo "usage: smoke-test.sh <base-url> [--insecure] [--resolve-local]" >&2
  exit 64
}

[ $# -ge 1 ] || usage
base_url="${1%/}"
shift
curl_opts=(--silent --output /dev/null --write-out "%{http_code}" --max-time 10)
while [ $# -gt 0 ]; do
  case "$1" in
    --insecure) curl_opts+=(--insecure) ;;
    --resolve-local)
      authority="${base_url#*://}"
      authority="${authority%%/*}"
      host="${authority%%:*}"
      for port in 80 443 "${authority##*:}"; do
        case "$port" in
          ''|*[!0-9]*) ;;
          *) curl_opts+=(--resolve "${host}:${port}:127.0.0.1") ;;
        esac
      done
      ;;
    *) usage ;;
  esac
  shift
done

attempts="${SMOKE_ATTEMPTS:-12}"
delay="${SMOKE_DELAY_SECONDS:-5}"

for path in / /app /api/auth/ping; do
  code=000
  for _ in $(seq 1 "$attempts"); do
    code=$(curl "${curl_opts[@]}" "${base_url}${path}" || true)
    case "$code" in 2??) break ;; esac
    sleep "$delay"
  done
  echo "smoke ${base_url}${path}: ${code}"
  case "$code" in
    2??) ;;
    *)
      echo "smoke test failed: ${base_url}${path} returned ${code} after $((attempts * delay)) s" >&2
      exit 1
      ;;
  esac
done
echo "smoke test passed: ${base_url}"
