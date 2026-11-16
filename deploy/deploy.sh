#!/usr/bin/env bash
# Release or roll back.
#   deploy/deploy.sh            build the current git commit, start it, run the smoke test
#   deploy/deploy.sh <tag>      start an earlier release (images are kept locally, tagged by commit); no rebuild
#   deploy/deploy.sh --list     releases deployed on this server, newest last
set -euo pipefail
cd "$(dirname "$0")"
ENV_FILE=${ENV_FILE:-./.env.prod}
set -a
# shellcheck disable=SC1090
. "$ENV_FILE"
set +a
compose() { docker compose -f docker-compose.prod.yml --env-file "$ENV_FILE" "$@"; }

if [ "${1:-}" = --list ]; then cat releases.log 2>/dev/null || echo "no releases yet"; exit 0; fi

if [ -n "${1:-}" ]; then
  export SEKO_TAG=$1
  docker image inspect "seko-api:$SEKO_TAG" "seko-web:$SEKO_TAG" > /dev/null || { echo "no local images tagged $SEKO_TAG" >&2; exit 1; }
  compose up -d --no-build
else
  SEKO_TAG=$(git rev-parse --short HEAD)
  export SEKO_TAG
  [ -z "$(git status --porcelain -- ..)" ] || echo "warning: uncommitted changes are included in $SEKO_TAG" >&2
  compose build
  compose up -d
fi

echo "waiting for the API to report healthy…"
for _ in $(seq 1 30); do
  [ "$(docker inspect -f '{{.State.Health.Status}}' "$(compose ps -q api)")" = healthy ] && break
  sleep 3
done
echo "$(date -u +%FT%TZ) $SEKO_TAG" >> releases.log
if ./smoke.sh "${SMOKE_URL:-$WEB_ORIGIN}"; then
  echo "release $SEKO_TAG is live"
else
  echo "smoke test failed: roll back with deploy/deploy.sh <previous tag>" >&2
  exit 1
fi
