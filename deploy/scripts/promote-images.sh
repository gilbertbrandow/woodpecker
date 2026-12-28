#!/usr/bin/env bash
set -euo pipefail

usage() {
  cat >&2 <<'EOF'
usage: promote-images.sh --repo-prefix <registry/owner> --commit <sha> --tag <release-tag> [--image <name>]...

Waits for <repo-prefix>/woodpecker-<name>:sha-<commit> for every image, then tags each
manifest as <release-tag> and latest without changing it, and checks both tags resolve
to the built digest.

  --image <name>   image to promote, repeatable (default: backend frontend edge backup)

Environment: WAIT_ATTEMPTS (default 40), WAIT_SECONDS (default 30), GITHUB_STEP_SUMMARY.
EOF
  exit 64
}

repo_prefix=""
commit=""
release_tag=""
images=()

while [ $# -gt 0 ]; do
  case "$1" in
    --repo-prefix) repo_prefix="${2:-}"; shift ;;
    --commit) commit="${2:-}"; shift ;;
    --tag) release_tag="${2:-}"; shift ;;
    --image) images+=("${2:-}"); shift ;;
    *) usage ;;
  esac
  shift
done

[ -n "$repo_prefix" ] && [ -n "$commit" ] && [ -n "$release_tag" ] || usage
[ ${#images[@]} -gt 0 ] || images=(backend frontend edge backup)
attempts="${WAIT_ATTEMPTS:-40}"
delay="${WAIT_SECONDS:-30}"
summary="${GITHUB_STEP_SUMMARY:-/dev/null}"

digest_of() {
  docker buildx imagetools inspect "$1" | awk '/^Digest:/ && !found {print $2; found=1}'
}

missing=()
for attempt in $(seq 1 "$attempts"); do
  missing=()
  for image in "${images[@]}"; do
    ref="${repo_prefix}/woodpecker-${image}:sha-${commit}"
    docker buildx imagetools inspect "$ref" > /dev/null 2>&1 || missing+=("$ref")
  done
  [ ${#missing[@]} -eq 0 ] && break
  echo "Attempt ${attempt}/${attempts}: waiting for ${missing[*]}"
  [ "$attempt" -eq "$attempts" ] || sleep "$delay"
done

if [ ${#missing[@]} -gt 0 ]; then
  for ref in "${missing[@]}"; do
    echo "::error title=Missing image::${ref} does not exist. The Build images run for ${commit} on main has not pushed it, or it failed its Trivy scan. Nothing was deployed."
  done
  exit 1
fi
echo "All ${#images[@]} images exist for ${commit}."

{
  echo "### Images deployed for ${release_tag}"
  echo
  echo "Commit \`${commit}\`, built and scanned by the Build images run on main."
  echo
  echo "| Image | Digest |"
  echo "| --- | --- |"
} >> "$summary"

for image in "${images[@]}"; do
  repo="${repo_prefix}/woodpecker-${image}"
  built=$(digest_of "${repo}:sha-${commit}")
  docker buildx imagetools create --prefer-index=false \
    --tag "${repo}:${release_tag}" --tag "${repo}:latest" "${repo}@${built}"
  for promoted_tag in "$release_tag" latest; do
    promoted=$(digest_of "${repo}:${promoted_tag}")
    if [ "$built" != "$promoted" ]; then
      echo "::error::${repo}:${promoted_tag} is ${promoted}, expected ${built}"
      exit 1
    fi
  done
  echo "Promoted ${repo}@${built} to ${release_tag} and latest."
  echo "| woodpecker-${image} | \`${built}\` |" >> "$summary"
done
