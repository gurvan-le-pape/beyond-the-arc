#!/usr/bin/env bash
# Checks that the deployed release keeps working once this commit's migrations have run. A
# deploy applies them while the old programs still serve, and a rollback runs the old code
# on the new schema, so a migration may not take away what that code uses. Run from the
# repo root:
#
#   scripts/ci/previous-release-check.sh <migrate-image> [<previous-prefix> [<previous-tag>]]
#
# In the order of a deploy: the previous release's schema and season, then <migrate-image>
# over that data, then the previous API and engine on the result. The previous release is by
# default the newest that main published.
#
# Each program connects as its own role, so a right the previous release needs and this
# commit takes back is a failure too.
#
# Not covered yet: what the engine's `match` writes, once it plays.
set -euo pipefail

migrate="$1"
previous="${2:-ghcr.io/gurvan-le-pape/beyond-the-arc}"
tag="${3:-}"
id="${BOOT_CHECK_ID:-local}"
season=$(sed -n 's/^journeys_season="\(.*\)"$/\1/p' scripts/ci/boot-check.sh)
network="previous-release-$id"
database="previous-release-db-$id"
api="previous-release-api-$id"
timeout_seconds=60
pulled=()

cleanup() {
  docker rm -fv "$api" "$database" > /dev/null 2>&1 || true
  docker network rm "$network" > /dev/null 2>&1 || true
}
trap 'cleanup; [ "${#pulled[@]}" -eq 0 ] || docker image rm "${pulled[@]}" > /dev/null 2>&1 || true' EXIT
cleanup

fail() {
  echo "::error::$1"
  exit 1
}

# retry <command>...: until it succeeds, for at most $timeout_seconds.
retry() {
  local elapsed=0
  until "$@" > /dev/null 2>&1; do
    elapsed=$((elapsed + 1))
    if [ "$elapsed" -ge "$timeout_seconds" ]; then
      echo "still failing after ${timeout_seconds}s: $*" >&2
      return 1
    fi
    sleep 1
  done
}

# run <role> <image> [<command>...]: once, on the database; its output only if it fails.
run() {
  local role="$1" output
  shift
  output=$(docker run --rm --network "$network" \
    -e DATABASE_URL="postgres://$role@$database:5432/boot" "$@" 2>&1) || {
    tail -20 <<< "$output"
    return 1
  }
}

# Every address of the previous API, by its own OpenAPI document. One that needs a value is
# refused here until this check knows which to give it: skipped, it would look checked.
probe() {
  retry docker exec "$api" wget -q -O /dev/null http://127.0.0.1:4000/api/health/ready || return 1
  docker exec -i "$api" node --input-type=module - << 'JS'
const base = "http://127.0.0.1:4000";
const { paths } = await (await fetch(`${base}/api/docs-json`)).json();
// The whole health check also reads the disk, which says nothing about the schema.
const addresses = Object.keys(paths).filter((path) => path !== "/api/health");
let failed = addresses.length === 0;
for (const path of addresses) {
  const required = (paths[path].get?.parameters ?? []).some((parameter) => parameter.required);
  const status = required ? "needs a value" : (await fetch(base + path)).status;
  if (status !== 200) failed = true;
  console.log(`  ${status} ${path}`);
}
process.exit(failed ? 1 : 0);
JS
}

# `latest` moves image by image. The commit it was built from names one release for all.
if [ -z "$tag" ]; then
  tag=$(docker buildx imagetools inspect --format '{{json .Image}}' "$previous/api:latest" |
    jq -er '[.. | .Labels? // empty | ."org.opencontainers.image.revision"] | first')
fi
# Those already here are used as they are, and stay.
for name in migrate api engine; do
  image="$previous/$name:$tag"
  docker image inspect "$image" > /dev/null 2>&1 && continue
  docker pull -q "$image" > /dev/null
  pulled+=("$image")
done
echo "Previous release: $tag"

docker network create "$network" > /dev/null
docker run -d --name "$database" --network "$network" \
  -e POSTGRES_HOST_AUTH_METHOD=trust -e POSTGRES_DB=boot "$(< scripts/ci/.postgres-image)" > /dev/null
# Over TCP: while it initialises, the server listens on its Unix socket only.
retry docker exec "$database" pg_isready -q -h 127.0.0.1 -U postgres -d boot
# As CloudNativePG does on a cluster: the migrations run as an owner who is no superuser.
docker exec "$database" psql -q -U postgres -d boot -c 'CREATE ROLE bta LOGIN' \
  -c 'ALTER DATABASE boot OWNER TO bta' -c 'CREATE ROLE bta_api LOGIN' -c 'CREATE ROLE bta_engine LOGIN'

echo "== The previous release, on its own schema"
broken="The previous release fails on its own schema: the check is broken, not the migration."
run bta "$previous/migrate:$tag" || fail "$broken"
# shellcheck disable=SC2086 # a year and its options
run bta_engine "$previous/engine:$tag" season $season || fail "$broken"
docker run -d --name "$api" --network "$network" \
  -e DATABASE_URL="postgres://bta_api@$database:5432/boot" "$previous/api:$tag" > /dev/null
probe || { docker logs --tail 20 "$api"; fail "$broken"; }

echo "== This commit's migrations, over its data"
run bta "$migrate" || fail "The migrations do not apply to a database that holds data."

echo "== The previous release, on the new schema"
hint="The deployed release breaks on this commit's schema. Add what the new code needs now, and remove what the old code uses in a later release (docs/ci-cd.md, Migrations)."
# Restarted, so that no answer comes from its memory or an open connection.
docker restart -t 5 "$api" > /dev/null
probe || { docker logs --tail 20 "$api"; fail "$hint"; }
# Without the season it wrote before, or it would write nothing.
docker exec "$database" psql -q -U postgres -d boot -c 'TRUNCATE seasons, players CASCADE'
# shellcheck disable=SC2086
run bta_engine "$previous/engine:$tag" season $season || fail "$hint"
echo "previous release check passed"
