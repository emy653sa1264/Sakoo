# shellcheck shell=bash
# Shared by deploy.sh, backup.sh and restore.sh (sourced, not run). Expects the caller to have cd'd into deploy/.
ENV_FILE=${ENV_FILE:-./.env.prod}
[ -r "$ENV_FILE" ] || { echo "missing $ENV_FILE (copy .env.prod.example)" >&2; exit 1; }

# Reads one key from the env file without running it through the shell, so `$`, `!` or spaces in other values
# (passwords) are never expanded here; docker compose parses the file itself.
env_value() {
  local v
  v=$(grep -E "^$1=" "$ENV_FILE" | tail -1 | cut -d= -f2-)
  v=${v%\"}; v=${v#\"}; v=${v%\'}; v=${v#\'}
  printf '%s' "$v"
}

compose() { docker compose -f docker-compose.prod.yml --env-file "$ENV_FILE" "$@"; }

# Runs a MongoDB tool (mongodump/mongorestore) in the mongo container as the root user. The credentials come from
# the container's own environment and reach the tool through a 0600 config file, never a command line (visible in ps).
mongo_tool() {
  # shellcheck disable=SC2016
  compose exec -T mongo sh -c '
    umask 077; f=$(mktemp)
    printf "password: %s\n" "$MONGO_INITDB_ROOT_PASSWORD" > "$f"
    "$0" --config "$f" --username "$MONGO_INITDB_ROOT_USERNAME" --authenticationDatabase admin "$@"; s=$?
    rm -f "$f"; exit $s' "$@"
}
