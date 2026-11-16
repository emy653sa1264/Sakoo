#!/usr/bin/env bash
# Restore a backup made by backup.sh:  deploy/restore.sh backups/20261116-031500
# Replaces the seko database and the uploaded files. Stop traffic first if you can (docker compose stop web).
set -euo pipefail
cd "$(dirname "$0")"
dir=${1:?usage: restore.sh backups/<stamp>}
# shellcheck source=deploy/lib.sh
. ./lib.sh

[ -s "$dir/mongo.archive.gz" ] || { echo "no $dir/mongo.archive.gz" >&2; exit 1; }
read -r -p "Replace the live database and uploads with $dir? Type yes: " answer
[ "$answer" = yes ] || exit 1

mongo_tool mongorestore --quiet --archive --gzip --drop --nsInclude 'seko.*' < "$dir/mongo.archive.gz"
if [ -s "$dir/uploads.tar.gz" ]; then
  compose exec -T api sh -c 'find /data/uploads -mindepth 1 -delete && tar -xzf - -C /data' < "$dir/uploads.tar.gz"
fi
compose restart api
echo "restored $dir"
