#!/usr/bin/env bash
set -euo pipefail

usage() {
  cat >&2 <<'EOF'
usage: deploy.sh --tag <image-tag> --url <site-url> [options]

Run from the directory that holds the compose files and .env.

  --compose-file <file>   compose file, repeatable (default: docker-compose.yml docker-compose-prod.yml)
  --wait-timeout <secs>   docker compose up --wait timeout (default: 180)
  --no-pull               use images already on the host
  --no-migrate            skip alembic upgrade head (rollbacks to an older release)
  --insecure              pass --insecure to the smoke test
  --resolve-local         smoke-test this host's edge: resolve the site's hostname to 127.0.0.1

Exit codes: 0 deployed; 1 failed before switching, running containers untouched;
2 failed after switching and rolled back to the previous tag; 3 failed and could not roll back.
EOF
  exit 64
}

tag=""
url=""
pull=1
migrate=1
wait_timeout=180
smoke_opts=()
compose_files=()

while [ $# -gt 0 ]; do
  case "$1" in
    --tag) tag="${2:-}"; shift ;;
    --url) url="${2:-}"; shift ;;
    --compose-file) compose_files+=("${2:-}"); shift ;;
    --wait-timeout) wait_timeout="${2:-}"; shift ;;
    --no-pull) pull=0 ;;
    --no-migrate) migrate=0 ;;
    --insecure) smoke_opts+=(--insecure) ;;
    --resolve-local) smoke_opts+=(--resolve-local) ;;
    *) usage ;;
  esac
  shift
done

[ -n "$tag" ] && [ -n "$url" ] || usage
if ! [[ "$tag" =~ ^[A-Za-z0-9_][A-Za-z0-9_.-]{0,127}$ ]]; then
  echo "deploy: '$tag' is not a valid image tag" >&2
  exit 64
fi
[ ${#compose_files[@]} -gt 0 ] || compose_files=(docker-compose.yml docker-compose-prod.yml)

script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
compose_args=()
for file in "${compose_files[@]}"; do
  compose_args+=(-f "$file")
done

log() {
  echo "deploy: $*"
}

error() {
  if [ "${DEPLOY_ANNOTATE:-0}" = "1" ]; then
    echo "::error title=Deploy::$*"
  fi
  echo "deploy: ERROR: $*" >&2
}

compose() {
  docker compose "${compose_args[@]}" "$@"
}

current_tag() {
  grep -E '^IMAGE_TAG=' .env 2>/dev/null | tail -n 1 | cut -d= -f2- || true
}

record_tag() {
  if grep -qE '^IMAGE_TAG=' .env; then
    sed -i.bak "s|^IMAGE_TAG=.*|IMAGE_TAG=$1|" .env
    rm -f .env.bak
  else
    echo "IMAGE_TAG=$1" >> .env
  fi
}

switch_to() {
  record_tag "$1"
  export IMAGE_TAG="$1"
  compose up -d --wait --wait-timeout "$wait_timeout" --remove-orphans \
    && compose restart nginx \
    && compose up -d --wait --wait-timeout "$wait_timeout"
}

smoke() {
  bash "$script_dir/smoke-test.sh" "$url" ${smoke_opts[@]+"${smoke_opts[@]}"}
}

prune_except() {
  local ref image_tag
  docker image ls --format '{{.Repository}}:{{.Tag}}' \
    | { grep -E '/woodpecker-(backend|frontend|edge|backup):' || true; } \
    | while read -r ref; do
        image_tag="${ref##*:}"
        if [ "$image_tag" = "$1" ] || [ "$image_tag" = "$2" ]; then
          continue
        fi
        if docker image rm "$ref" > /dev/null 2>&1; then
          log "pruned $ref"
        else
          log "kept $ref (still in use)"
        fi
      done
  docker image prune -f > /dev/null
}

[ -f .env ] || { touch .env; chmod 600 .env; }
previous="$(current_tag)"
log "phase record: previous tag ${previous:-none}, target $tag"

if [ "$pull" = "1" ]; then
  log "phase pull: $tag"
  if ! IMAGE_TAG="$tag" compose --profile backup pull; then
    error "pulling $tag failed; the running containers were not touched"
    exit 1
  fi
fi

if [ "$migrate" = "1" ]; then
  log "phase migrate: alembic upgrade head with the $tag backend image"
  if ! IMAGE_TAG="${previous:-$tag}" compose up -d --wait --wait-timeout "$wait_timeout" db; then
    error "the database did not become healthy; the running containers were not touched"
    exit 1
  fi
  if ! IMAGE_TAG="$tag" compose run --rm --no-deps -T backend alembic upgrade head; then
    error "migrating with $tag failed; the running containers were not touched"
    exit 1
  fi
fi

log "phase switch: up --wait on $tag"
if switch_to "$tag"; then
  log "phase smoke: $url"
  if smoke; then
    log "phase prune: keeping $tag and ${previous:-nothing else}"
    prune_except "$tag" "$previous"
    compose images
    log "deployed $tag"
    exit 0
  fi
fi

if [ -z "$previous" ] || [ "$previous" = "$tag" ]; then
  error "deploying $tag failed and there is no previous tag to roll back to"
  compose ps -a
  exit 3
fi

log "phase rollback: up --wait on $previous"
if switch_to "$previous" && smoke; then
  error "deploying $tag failed; rolled back to $previous. Migrations were not downgraded."
  compose ps
  exit 2
fi

error "deploying $tag failed, and rolling back to $previous failed too"
compose ps -a
exit 3
