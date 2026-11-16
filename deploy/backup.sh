#!/usr/bin/env bash
# Nightly backup: MongoDB dump + uploaded files, kept for KEEP_DAYS (default 14).
# Cron (as the deploy user):  15 3 * * * /opt/seko/deploy/backup.sh >> /opt/seko/deploy/backups/backup.log 2>&1
# Copy deploy/backups off the server too, encrypted (age/gpg): a backup on the same disk is not a backup.
set -euo pipefail
# Backups hold every user's personal data: readable by the owner only.
umask 077
cd "$(dirname "$0")"
# shellcheck source=deploy/lib.sh
. ./lib.sh
KEEP_DAYS=${KEEP_DAYS:-14}

stamp=$(date +%Y%m%d-%H%M%S)
out="backups/$stamp"
mkdir -p "$out"
chmod 700 backups

mongo_tool mongodump --quiet --archive --gzip --db seko > "$out/mongo.archive.gz"
compose exec -T api tar -czf - -C /data uploads > "$out/uploads.tar.gz"

# A zero-byte dump means the dump failed even if the exit code didn't say so.
[ -s "$out/mongo.archive.gz" ] || { echo "backup $stamp: empty mongo dump" >&2; exit 1; }
find backups -mindepth 1 -maxdepth 1 -type d -mtime +"$KEEP_DAYS" -exec rm -rf {} +
echo "backup $stamp ok: $(du -sh "$out" | cut -f1)"
