#!/usr/bin/env bash
set -euo pipefail

usage() {
  cat >&2 <<'EOF'
usage: rehearse-deploy.sh images|certs|first|failing-migration|failing-health|prune

Runs deploy.sh against a local compose stack built from local images, the way CI does.
Needs GHCR_OWNER, ENV_FILE, COMPOSE_FILE, COMPOSE_PROJECT_NAME and the backend's
compose variables, and a backend image at ghcr.io/<GHCR_OWNER>/woodpecker-backend:good.
EOF
  exit 64
}

[ "$#" -eq 1 ] || usage

repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
deploy="$repo_root/deploy/scripts/deploy.sh"
smoke_test="$repo_root/deploy/scripts/smoke-test.sh"
owner="${GHCR_OWNER:?set GHCR_OWNER}"
: "${ENV_FILE:?set ENV_FILE}"
export PULL=0
export SITE_URL=https://woodpeckerchess.com
export SMOKE_CURL_ARGS="--insecure --resolve woodpeckerchess.com:443:127.0.0.1"
read -ra smoke_curl_args <<< "$SMOKE_CURL_ARGS"

ref() {
  echo "ghcr.io/${owner}/woodpecker-$1:$2"
}

die() {
  echo "::error::rehearsal: $*"
  exit 1
}

container() {
  docker compose ps -q "$1" | head -n1
}

expect_serving() {
  local tag="$1" backend edge image
  backend="$(container backend)"
  edge="$(container nginx)"
  [ -n "$backend" ] || die "no backend container is running"
  image="$(docker inspect --format '{{.Config.Image}}' "$backend")"
  [ "$image" = "$(ref backend "$tag")" ] || die "backend runs ${image}, expected $(ref backend "$tag")"
  [ "$(docker inspect --format '{{.State.Health.Status}}' "$backend")" = healthy ] || die "backend is not healthy"
  [ "$(docker inspect --format '{{.State.Health.Status}}' "$edge")" = healthy ] || die "edge is not healthy"
  grep -qx "IMAGE_TAG=${tag}" "$ENV_FILE" || die "${ENV_FILE} does not record IMAGE_TAG=${tag}"
  "$smoke_test" "$SITE_URL" "${smoke_curl_args[@]}"
  echo "rehearsal: ${tag} is serving and healthy"
}

run_deploy() {
  local expected="$1" log="$2" code
  shift 2
  set +e
  "$deploy" "$@" 2>&1 | tee "$log"
  code="${PIPESTATUS[0]}"
  set -e
  [ "$code" = "$expected" ] || die "deploy.sh $* exited ${code}, expected ${expected}"
  echo "rehearsal: deploy.sh $* exited ${code} as expected"
}

tag_alias() {
  local from="$1" to="$2" service
  for service in "${@:3}"; do
    docker tag "$(ref "$service" "$from")" "$(ref "$service" "$to")"
  done
}

images() {
  docker image inspect "$(ref backend good)" > /dev/null
  docker build --target prod -t "$(ref frontend good)" "$repo_root/frontend"
  docker build -t "$(ref edge good)" "$repo_root/deploy/nginx"
}

build_broken_migration() {
  local head
  head="$(docker run --rm --entrypoint alembic "$(ref backend good)" heads | awk '/\(head\)/ {print $1}')"
  [ -n "$head" ] || die "could not read the migration head of $(ref backend good)"
  docker build --build-arg "BASE=$(ref backend good)" --build-arg "DOWN_REVISION=${head}" \
    -t "$(ref backend broken-migration)" "$repo_root/deploy/rehearsal/broken-migration"
  tag_alias good broken-migration frontend edge
}

build_broken_health() {
  docker build --build-arg "BASE=$(ref backend good)" \
    -t "$(ref backend broken-health)" "$repo_root/deploy/rehearsal/broken-health"
  tag_alias good broken-health frontend edge
}

certs() {
  local live=/etc/letsencrypt/live/woodpeckerchess.com
  sudo mkdir -p "$live" /var/www/certbot
  sudo openssl req -x509 -nodes -newkey rsa:2048 -days 1 -subj /CN=woodpeckerchess.com \
    -keyout "$live/privkey.pem" -out "$live/fullchain.pem"
}

first() {
  run_deploy 0 "$RUNNER_TEMP/deploy-first.log" deploy good
  expect_serving good
  local backend
  backend="$(container backend)"
  [ "$(docker exec "$backend" id -u):$(docker exec "$backend" id -g)" = "10001:10001" ] \
    || die "the backend, and so its health check, does not run as 10001:10001"
  docker inspect --format 'backend user={{.Config.User}} health={{json .State.Health}}' "$backend"
}

failing_migration() {
  local before after
  build_broken_migration
  before="$(container backend)"
  run_deploy 1 "$RUNNER_TEMP/deploy-failing-migration.log" deploy broken-migration
  grep -q "migration with broken-migration failed; running containers untouched" "$RUNNER_TEMP/deploy-failing-migration.log" \
    || die "deploy.sh did not report the failed migration"
  after="$(container backend)"
  [ "$before" = "$after" ] || die "the backend container changed from ${before} to ${after}"
  echo "rehearsal: backend container ${after} untouched"
  expect_serving good
}

failing_health() {
  build_broken_health
  run_deploy 2 "$RUNNER_TEMP/deploy-failing-health.log" deploy broken-health
  grep -q "deploy to broken-health failed its health gate or smoke test; rolled back to good" "$RUNNER_TEMP/deploy-failing-health.log" \
    || die "deploy.sh did not name the tag it rolled back to"
  expect_serving good
}

prune() {
  tag_alias good good-again backend frontend edge
  run_deploy 0 "$RUNNER_TEMP/deploy-prune.log" deploy good-again
  expect_serving good-again
  local service tags
  for service in backend frontend edge; do
    tags="$(docker image ls "ghcr.io/${owner}/woodpecker-${service}" --format '{{.Tag}}' | sort | tr '\n' ' ')"
    [ "$tags" = "good good-again " ] || die "woodpecker-${service} keeps tags '${tags}', expected the current and previous only"
    echo "rehearsal: woodpecker-${service} keeps ${tags}"
  done
}

case "$1" in
  images) images ;;
  certs) certs ;;
  first) first ;;
  failing-migration) failing_migration ;;
  failing-health) failing_health ;;
  prune) prune ;;
  *) usage ;;
esac
