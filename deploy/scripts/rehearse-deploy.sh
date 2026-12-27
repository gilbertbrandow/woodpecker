#!/usr/bin/env bash
set -euo pipefail

usage() {
  echo "usage: rehearse-deploy.sh --backend <image> --frontend <image> --edge <image> --workdir <empty dir>" >&2
  exit 64
}

backend=""
frontend=""
edge=""
workdir=""
while [ $# -gt 0 ]; do
  case "$1" in
    --backend) backend="${2:-}"; shift ;;
    --frontend) frontend="${2:-}"; shift ;;
    --edge) edge="${2:-}"; shift ;;
    --workdir) workdir="${2:-}"; shift ;;
    *) usage ;;
  esac
  shift
done
[ -n "$backend" ] && [ -n "$frontend" ] && [ -n "$edge" ] && [ -n "$workdir" ] || usage

repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
owner=rehearsal
registry="ghcr.io/${owner}"
export COMPOSE_PROJECT_NAME=woodpecker-rehearsal
export SMOKE_ATTEMPTS="${SMOKE_ATTEMPTS:-6}"
export SMOKE_DELAY_SECONDS="${SMOKE_DELAY_SECONDS:-5}"
export REHEARSAL_HTTP_PORT="${REHEARSAL_HTTP_PORT:-8080}"
export REHEARSAL_HTTPS_PORT="${REHEARSAL_HTTPS_PORT:-8443}"
site="https://localhost:${REHEARSAL_HTTPS_PORT}"
compose_files=(--compose-file docker-compose.yml --compose-file docker-compose-prod.yml --compose-file docker-compose-rehearsal.yml)
deploy_opts=(--url "$site" --insecure --no-pull --wait-timeout 120 "${compose_files[@]}")

step() {
  echo
  echo "=== rehearsal: $*"
}

fail() {
  echo "rehearsal: FAILED: $*" >&2
  rehearsal_compose ps -a >&2 || true
  rehearsal_compose logs --tail 50 backend >&2 || true
  exit 1
}

rehearsal_compose() {
  (cd "$workdir" && docker compose -f docker-compose.yml -f docker-compose-prod.yml -f docker-compose-rehearsal.yml "$@")
}

run_deploy() {
  local status=0
  (cd "$workdir" && ./scripts/deploy.sh --tag "$1" "${deploy_opts[@]}") > "$workdir/deploy-$1.log" 2>&1 || status=$?
  cat "$workdir/deploy-$1.log"
  return "$status"
}

expect_exit() {
  local expected="$1" tag="$2" status=0
  run_deploy "$tag" || status=$?
  [ "$status" = "$expected" ] || fail "deploy.sh --tag $tag exited $status, expected $expected"
  echo "rehearsal: deploy.sh --tag $tag exited $status as expected"
}

running_image() {
  docker inspect --format '{{.Config.Image}}' "$(rehearsal_compose ps -q "$1")"
}

assert_serving() {
  local tag="$1" service id health
  for service in backend frontend nginx; do
    [ "$(running_image "$service")" = "${registry}/woodpecker-$( [ "$service" = nginx ] && echo edge || echo "$service"):${tag}" ] \
      || fail "$service runs $(running_image "$service"), expected tag $tag"
  done
  id="$(rehearsal_compose ps -q backend)"
  health="$(docker inspect --format '{{.State.Health.Status}}' "$id")"
  [ "$health" = healthy ] || fail "backend health is $health"
  [ "$(cd "$workdir" && grep -E '^IMAGE_TAG=' .env | cut -d= -f2)" = "$tag" ] || fail ".env does not record IMAGE_TAG=$tag"
  "$repo_root/deploy/scripts/smoke-test.sh" "$site" --insecure > /dev/null || fail "smoke test failed while $tag is serving"
  echo "rehearsal: $tag is serving; backend Health.Status=$health, User=$(docker inspect --format '{{.Config.User}}' "$id")"
}

container_ids() {
  rehearsal_compose ps -q | sort | tr '\n' ' '
}

cleanup() {
  if [ "${REHEARSAL_KEEP:-0}" != "1" ]; then
    rehearsal_compose down -v --remove-orphans > /dev/null 2>&1 || true
  fi
}
trap cleanup EXIT

step "set up $workdir"
mkdir -p "$workdir/scripts" "$workdir/certbot" "$workdir/letsencrypt/live/woodpeckerchess.com"
cp "$repo_root/docker-compose.yml" "$repo_root/docker-compose-prod.yml" "$repo_root/deploy/rehearsal/docker-compose-rehearsal.yml" "$workdir/"
cp "$repo_root/deploy/scripts/deploy.sh" "$repo_root/deploy/scripts/smoke-test.sh" "$workdir/scripts/"
openssl req -x509 -nodes -newkey rsa:2048 -days 1 -subj /CN=woodpeckerchess.com \
  -keyout "$workdir/letsencrypt/live/woodpeckerchess.com/privkey.pem" \
  -out "$workdir/letsencrypt/live/woodpeckerchess.com/fullchain.pem" 2> /dev/null
chmod 644 "$workdir/letsencrypt/live/woodpeckerchess.com/privkey.pem"
cat > "$workdir/.env" <<EOF
POSTGRES_DB=woodpecker
POSTGRES_USER=woodpecker
POSTGRES_PASSWORD=rehearsal
SECRET_KEY=rehearsal-secret
LICHESS_CLIENT_ID=woodpecker-rehearsal
LICHESS_REDIRECT_URI=${site}/api/auth/callback
APP_ORIGIN=${site}
SESSION_COOKIE_SECURE=1
MAX_USERS=0
SENTRY_DSN=
BACKUP_BUCKET=unused
GHCR_OWNER=${owner}
EOF
chmod 600 "$workdir/.env"

step "build the broken images"
docker build --quiet -t woodpecker-rehearsal-broken-health - > /dev/null <<EOF
FROM ${backend}
USER root
RUN sed -i 's|return jsonify({"status": "ok"})|return Response(status=500)|' app/routes/health.py && grep -q 'status=500' app/routes/health.py
USER 10001:10001
EOF
head_revision="$(docker run --rm --entrypoint alembic "$backend" heads | awk '/\(head\)/ {print $1}')"
[ -n "$head_revision" ] || fail "could not read the backend image's migration head"
docker build --quiet -t woodpecker-rehearsal-broken-migration - > /dev/null <<EOF
FROM ${backend}
USER root
RUN printf '%s\n' 'revision = "zzrehearsalfail"' 'down_revision = "${head_revision}"' '' '' 'def upgrade() -> None:' '    raise RuntimeError("rehearsal: deliberately failing migration")' '' '' 'def downgrade() -> None:' '    pass' > migrations/versions/zz_rehearsal_fail.py
USER 10001:10001
EOF

tag_release() {
  docker tag "$2" "${registry}/woodpecker-backend:$1"
  docker tag "$frontend" "${registry}/woodpecker-frontend:$1"
  docker tag "$edge" "${registry}/woodpecker-edge:$1"
}
step "first deploy, r1, with no previous tag"
tag_release r1 "$backend"
expect_exit 0 r1
assert_serving r1

step "deploy r2, then r3: prune keeps the current and previous tags only"
tag_release r2 "$backend"
expect_exit 0 r2
tag_release r3 "$backend"
expect_exit 0 r3
assert_serving r3
leftover="$(docker image ls --format '{{.Repository}}:{{.Tag}}' | grep -E "^${registry}/woodpecker-[a-z]+:r1$" || true)"
[ -z "$leftover" ] || fail "r1 images were not pruned: $leftover"
for tag in r2 r3; do
  docker image inspect "${registry}/woodpecker-backend:${tag}" > /dev/null || fail "${tag} was pruned"
done
echo "rehearsal: r1 pruned, r2 and r3 kept"

step "deploy r4, whose /health returns 500: rolls back to r3"
tag_release r4 woodpecker-rehearsal-broken-health
expect_exit 2 r4
grep -q "rolled back to r3" "$workdir/deploy-r4.log" || fail "deploy.sh did not name r3 as the rollback tag"
assert_serving r3

step "deploy r5, whose migration fails: running containers untouched"
tag_release r5 woodpecker-rehearsal-broken-migration
before="$(container_ids)"
expect_exit 1 r5
grep -q "migrating with r5 failed" "$workdir/deploy-r5.log" || fail "deploy.sh did not report the failed migration"
after="$(container_ids)"
[ "$before" = "$after" ] || fail "containers changed: before [$before], after [$after]"
assert_serving r3
echo "rehearsal: container IDs unchanged: $after"

step "all cases passed"
