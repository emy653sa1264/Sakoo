#!/usr/bin/env bash
# Restore a backup made by backup.sh:  deploy/restore.sh backups/20261116-031500
# Replaces the seko database and the uploaded files. Stop traffic first if you can (docker compose stop web).
set -euo pipefail
arg=${1:?usage: restore.sh <path to backups/<stamp>>}
# Resolve the backup path from where the operator ran us, before moving into deploy/.
dir=$(cd "$(dirname "$arg")" && pwd)/$(basename "$arg")
cd "$(dirname "$0")"
# shellcheck source=deploy/lib.sh
. ./lib.sh

[ -s "$dir/mongo.archive.gz" ] || { echo "no $dir/mongo.archive.gz" >&2; exit 1; }
read -r -p "Replace the live database and uploads with $dir? Type yes: " answer
[ "$answer" = yes ] || exit 1

# No traffic or API writes while the data is replaced.
compose stop web api
mongo_tool mongorestore --quiet --archive --gzip --drop --nsInclude 'seko.*' < "$dir/mongo.archive.gz"
if [ -s "$dir/uploads.tar.gz" ]; then
  compose run --rm --no-deps -T --entrypoint sh api -c 'find /data/uploads -mindepth 1 -delete && tar -xzf - -C /data' < "$dir/uploads.tar.gz"
fi
# Sessions, OTPs and rate limits newer than the backup would point at data that no longer exists: everyone signs in again.
compose exec -T redis redis-cli FLUSHDB > /dev/null
compose up -d api web
echo "restored $dir"
