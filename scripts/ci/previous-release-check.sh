#!/usr/bin/env bash
# Checks that the deployed release keeps working once this commit's migrations have run.
# A deploy applies them while the old pods still serve, and a rollback runs the old code
# on the new schema, so a migration may not take away anything that code uses. Run from
# the repo root:
#
#   scripts/ci/previous-release-check.sh <migrate-image> [<previous-prefix> [<previous-tag>]]
#
# In the order of a deploy: the previous release's schema, one league's season, then
# <migrate-image> over that data, then the previous backend and scheduler on the result.
# The previous release is by default the newest one main published.
set -euo pipefail

migrate="$1"
previous="${2:-ghcr.io/gurvan-le-pape/beyond-the-arc}"
tag="${3:-}"
id="${BOOT_CHECK_ID:-local}"
network="previous-release-$id"
database="previous-release-db-$id"
app="previous-release-app-$id"
database_url="postgres://postgres:boot@$database:5432/boot"
timeout_seconds=60
images=()

cleanup() {
  docker rm -fv "$app" "$database" > /dev/null 2>&1 || true
  docker network rm "$network" > /dev/null 2>&1 || true
  [ "${#images[@]}" -eq 0 ] || docker image rm "${images[@]}" > /dev/null 2>&1 || true
}
trap cleanup EXIT
cleanup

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

fail() {
  echo "::error::$1"
  exit 1
}

# quiet <command>...: its output only if it fails.
quiet() {
  local output
  output=$("$@" 2>&1) || {
    tail -20 <<< "$output"
    return 1
  }
}

run() {
  docker run --rm -i --network "$network" -e DATABASE_URL="$database_url" "$@"
}

probe() {
  run -e OPENAPI="$openapi" "$previous/backend:$tag" \
    node --input-type=module - "http://$app:4000" < scripts/ci/previous-release-probe.mjs && return
  echo "Its errors:"
  docker logs --since "$started" "$app" 2>&1 | jq -rR 'fromjson? | select(.level == "error") | .err.message // .msg' |
    grep -v '^[[:space:]]*$' | sort | uniq -c | sort -rn | head -10
  return 1
}

# `latest` moves image by image. The commit it was built from names the same release for
# all three.
if [ -z "$tag" ]; then
  tag=$(docker buildx imagetools inspect --format '{{json .Image}}' "$previous/backend:latest" |
    jq -er '[.. | .Labels? // empty | ."org.opencontainers.image.revision"] | first')
fi
# Those already here are used as they are, and stay.
for name in backend backend-migrate scheduler; do
  image="$previous/$name:$tag"
  docker image inspect "$image" > /dev/null 2>&1 && continue
  docker pull -q "$image" > /dev/null
  images+=("$image")
done
echo "Previous release: $tag"

docker network create "$network" > /dev/null
docker run -d --name "$database" --network "$network" \
  -e POSTGRES_PASSWORD=boot -e POSTGRES_DB=boot "$(< scripts/ci/.postgres-image)" > /dev/null
# Over TCP: during initialisation the server listens on its Unix socket only.
retry docker exec "$database" pg_isready -q -h 127.0.0.1 -U postgres -d boot

echo "== The previous release, on its own schema"
quiet run "$previous/backend-migrate:$tag"
quiet run "$previous/scheduler:$tag" python -m scripts.e2e_seed
# The previous release's own list of endpoints: one this commit removes is still served
# while it deploys. The script writes to ../../docs from the image's /app.
openapi=$(docker run --rm -u 0 "$previous/backend:$tag" \
  sh -c 'mkdir /docs && node dist/scripts/generate-openapi.js > /dev/null && cat /docs/openapi.json' |
  jq -c '{paths: .paths | map_values(select(.get) | {get: {parameters: .get.parameters}})}')
started=$(date -u +%Y-%m-%dT%H:%M:%SZ)
docker run -d --name "$app" --network "$network" \
  -e NODE_ENV=production -e DATABASE_URL="$database_url" \
  -e FRONTEND_URL=https://boot-check.invalid "$previous/backend:$tag" > /dev/null
retry docker exec "$app" wget -q -O /dev/null http://127.0.0.1:4000/api/leagues
probe || fail "The previous release fails on its own schema: the check is broken, not the migration."
# Five matches for its scheduler to generate on the new schema.
docker exec -i "$database" psql -q -v ON_ERROR_STOP=1 -U postgres -d boot << 'SQL'
CREATE TEMP TABLE due AS SELECT id FROM matches ORDER BY starts_at DESC, id LIMIT 5;
DELETE FROM match_events WHERE match_id IN (SELECT id FROM due);
UPDATE matches SET status = 'scheduled', starts_at = now() - interval '1 minute',
  home_team_score = NULL, away_team_score = NULL, box_score = NULL, forfeit = false,
  overtime = false, home_period_scores = '{}', away_period_scores = '{}'
WHERE id IN (SELECT id FROM due);
SQL

echo "== This commit's migrations, over its data"
quiet run "$migrate" || fail "The migrations do not apply to a database that holds a season."

echo "== The previous release, on the new schema"
hint="The deployed release breaks on this commit's schema. Add what the new code needs now, and remove what the old code uses in a later release (docs/data-model.md)."
# Restarted so that no answer comes from its cache.
started=$(date -u +%Y-%m-%dT%H:%M:%SZ)
docker restart -t 1 "$app" > /dev/null
retry docker exec "$app" wget -q -O /dev/null http://127.0.0.1:4000/api/health/live || fail "$hint"
# A migration may empty the generated tables on purpose, for the season to be set up
# again (20261220170000_regenerate_season). The previous release's scheduler then sets
# it up, as it would after the deploy, and the backend is probed on what it wrote: with
# no data left there is nothing to request by id.
matches=$(docker exec "$database" psql -Atq -U postgres -d boot -c 'SELECT count(*) FROM matches')
if [ "$matches" -eq 0 ]; then
  echo "The migrations emptied the generated tables: its scheduler sets the season up again"
  quiet run "$previous/scheduler:$tag" python -m scripts.e2e_seed || fail "$hint"
  echo "Its scheduler set the season up and generated the matches due"
fi
probe || fail "$hint"
if [ "$matches" -gt 0 ]; then
  quiet run "$previous/scheduler:$tag" python -m scripts.e2e_seed || fail "$hint"
  echo "Its scheduler generated the matches due"
fi
echo "previous release check passed"
