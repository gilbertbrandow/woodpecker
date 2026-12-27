#!/usr/bin/env bash
set -euo pipefail

readonly EXIT_UNTOUCHED=1
readonly EXIT_ROLLED_BACK=2
readonly EXIT_ROLLBACK_FAILED=3

usage() {
  cat >&2 <<'EOF'
usage: deploy.sh deploy|rollback <image-tag>

deploy    pull, migrate, switch, smoke-test; roll back to the previous tag on failure
rollback  pull, switch, smoke-test (no migration); restore the previous tag on failure

Environment:
  COMPOSE_FILE      compose files (default docker-compose.yml:docker-compose-prod.yml)
  SITE_URL          base URL to smoke-test (default https://woodpeckerchess.com)
  SMOKE_CURL_ARGS   extra curl options for the smoke test, split on spaces
  WAIT_TIMEOUT      seconds for docker compose up --wait (default 180)
  ENV_FILE          file holding IMAGE_TAG= for the host (default .env)
  GHCR_OWNER        image owner; read from ENV_FILE when unset
  IMAGE_PREFIX      images pruned by tag (default ghcr.io/<GHCR_OWNER>/woodpecker-)
  PULL              0 skips docker compose pull (default 1)
  EXPECTED_DIGESTS  space-separated repo@sha256:... the pulled images must match
  ANNOTATIONS       github prints ::error:: lines for GitHub Actions
EOF
  exit 64
}

[ "$#" -eq 2 ] || usage
mode="$1"
target="$2"
case "$mode" in deploy | rollback) ;; *) usage ;; esac
[ -n "$target" ] || usage

script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
export COMPOSE_FILE="${COMPOSE_FILE:-docker-compose.yml:docker-compose-prod.yml}"
site_url="${SITE_URL:-https://woodpeckerchess.com}"
read -ra smoke_curl_args <<< "${SMOKE_CURL_ARGS:-}"
wait_timeout="${WAIT_TIMEOUT:-180}"
env_file="${ENV_FILE:-.env}"
pull="${PULL:-1}"
read -ra expected_digests <<< "${EXPECTED_DIGESTS:-}"

log() {
  echo "[deploy] $*"
}

fail() {
  local code="$1"
  shift
  echo "[deploy] FAILED: $*" >&2
  if [ "${ANNOTATIONS:-}" = "github" ]; then
    echo "::error::$*"
  fi
  exit "$code"
}

env_file_value() {
  [ -f "$env_file" ] || return 0
  grep -E "^$1=" "$env_file" | tail -n1 | cut -d= -f2- || true
}

set_env_tag() {
  local tag="$1" tmp
  tmp="$(mktemp)"
  if [ -f "$env_file" ]; then
    grep -vE '^IMAGE_TAG=' "$env_file" > "$tmp" || true
  fi
  echo "IMAGE_TAG=${tag}" >> "$tmp"
  if [ -f "$env_file" ]; then
    cat "$tmp" > "$env_file"
  else
    cp "$tmp" "$env_file"
  fi
  rm -f "$tmp"
  log "recorded IMAGE_TAG=${tag} in ${env_file}"
}

at() {
  local tag="$1"
  shift
  IMAGE_TAG="$tag" docker compose "$@"
}

running_backend_tag() {
  local id image
  id="$(docker compose ps -q backend 2>/dev/null | head -n1 || true)"
  [ -n "$id" ] || return 0
  image="$(docker inspect --format '{{.Config.Image}}' "$id" 2>/dev/null || true)"
  case "$image" in *:*) echo "${image##*:}" ;; esac
}

switch_to() {
  local tag="$1"
  log "phase=switch tag=${tag} wait-timeout=${wait_timeout}s"
  at "$tag" up -d --wait --wait-timeout "$wait_timeout" --no-build --remove-orphans || return 1
  at "$tag" restart nginx || return 1
  at "$tag" up -d --wait --wait-timeout "$wait_timeout" --no-build --no-deps nginx || return 1
  at "$tag" ps --format '{{.Service}}: {{.Image}} {{.Status}}'
}

smoke() {
  log "phase=smoke url=${site_url}"
  "$script_dir/smoke-test.sh" "$site_url" ${smoke_curl_args[@]+"${smoke_curl_args[@]}"}
}

diagnostics() {
  local tag="$1"
  at "$tag" ps -a --format '{{.Service}}: {{.Image}} {{.Status}}' || true
  at "$tag" logs --no-color --tail 40 backend nginx || true
}

report_images() {
  local tag="$1" ref digests
  for ref in $(at "$tag" --profile backup config --images | sort -u); do
    digests="$(docker image inspect --format '{{join .RepoDigests " "}}' "$ref" 2>/dev/null || true)"
    log "image ${ref} ${digests:-no-repo-digest}"
  done
}

verify_digests() {
  local expected repo actual
  for expected in ${expected_digests[@]+"${expected_digests[@]}"}; do
    repo="${expected%@*}"
    actual="$(docker image inspect --format '{{join .RepoDigests " "}}' "${repo}:${target}" 2>/dev/null || true)"
    case " ${actual} " in
      *" ${expected} "*) log "digest ok ${repo}:${target} ${expected#*@}" ;;
      *) fail "$EXIT_UNTOUCHED" "${repo}:${target} is not ${expected#*@} (has: ${actual:-nothing}); running containers untouched" ;;
    esac
  done
}

prune() {
  local keep_a="$1" keep_b="$2" prefix ref tag
  prefix="${IMAGE_PREFIX:-ghcr.io/${GHCR_OWNER}/woodpecker-}"
  log "phase=prune keep=${keep_a},${keep_b:-none} prefix=${prefix}"
  docker image ls --format '{{.Repository}}:{{.Tag}}' | sort -u | while read -r ref; do
    case "$ref" in "${prefix}"*) ;; *) continue ;; esac
    tag="${ref##*:}"
    if [ "$tag" = "$keep_a" ] || [ "$tag" = "$keep_b" ] || [ "$tag" = "<none>" ]; then
      continue
    fi
    if docker image rm "$ref" > /dev/null 2>&1; then
      log "pruned ${ref}"
    else
      log "kept ${ref} (in use)"
    fi
  done
  docker image prune -f > /dev/null
}

compose_up_help="$(docker compose up --help 2> /dev/null || true)"
case "$compose_up_help" in
  *--wait-timeout*) ;;
  *) fail "$EXIT_UNTOUCHED" "docker compose $(docker compose version --short 2> /dev/null || echo '?') has no up --wait-timeout; running containers untouched"
    ;;
esac

GHCR_OWNER="${GHCR_OWNER:-$(env_file_value GHCR_OWNER)}"
export GHCR_OWNER

previous="$(env_file_value IMAGE_TAG)"
if [ -z "$previous" ]; then
  previous="$(running_backend_tag)"
fi
log "phase=record mode=${mode} target=${target} previous=${previous:-none}"

if [ "$pull" != "0" ]; then
  log "phase=pull tag=${target}"
  at "$target" --profile backup pull --quiet \
    || fail "$EXIT_UNTOUCHED" "pulling ${target} failed; running containers untouched"
else
  log "phase=pull skipped"
fi
verify_digests

for image in $(at "$target" config --images); do
  case "$image" in "${IMAGE_PREFIX:-ghcr.io/${GHCR_OWNER}/woodpecker-}"*) ;; *) continue ;; esac
  docker image inspect "$image" > /dev/null 2>&1 \
    || fail "$EXIT_UNTOUCHED" "${image} is not on the host; running containers untouched"
done

if [ "$mode" = "deploy" ]; then
  if [ -z "$(docker compose ps --status running -q db 2> /dev/null || true)" ]; then
    log "phase=migrate db is not running; starting it"
    at "${previous:-$target}" up -d --wait --wait-timeout "$wait_timeout" --no-build db \
      || fail "$EXIT_UNTOUCHED" "the database did not become healthy"
  fi
  log "phase=migrate tag=${target} (previous release keeps serving)"
  at "$target" run --rm --no-deps -T backend alembic upgrade head \
    || fail "$EXIT_UNTOUCHED" "migration with ${target} failed; running containers untouched"
fi

if switch_to "$target" && smoke; then
  set_env_tag "$target"
  report_images "$target"
  prune "$target" "$previous"
  log "phase=done ${mode} to ${target} succeeded"
  exit 0
fi

log "phase=rollback ${mode} to ${target} failed its health gate or smoke test"
diagnostics "$target"

if [ -z "$previous" ] || [ "$previous" = "$target" ]; then
  fail "$EXIT_ROLLBACK_FAILED" "${mode} to ${target} failed and there is no previous tag to roll back to"
fi

if switch_to "$previous" && smoke; then
  set_env_tag "$previous"
  report_images "$previous"
  fail "$EXIT_ROLLED_BACK" "${mode} to ${target} failed its health gate or smoke test; rolled back to ${previous}"
fi

diagnostics "$previous"
fail "$EXIT_ROLLBACK_FAILED" "${mode} to ${target} failed and rolling back to ${previous} failed too"
