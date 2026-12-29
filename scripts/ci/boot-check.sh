#!/usr/bin/env bash
# Starts the production images, the API on a PostgreSQL that `migrate` has just filled, and
# checks that they answer. Lint, tests and the application builds run with dev dependencies
# and never start anything, so they miss a crash at startup and a package or a file an image
# does not ship. Run from the repo root:
#
#   scripts/ci/boot-check.sh [<image-prefix> <tag>]
#
# With arguments it checks the images scripts/ci/images.sh names for <image-prefix> and
# <tag>, which must exist. Without, it builds them first (scripts/ci/build-images.sh) and
# removes them afterwards.
#
# With E2E=1 it also runs the end-to-end journeys (e2e/v1), through a Traefik with the
# routes and the headers of the cluster.
# With E2E_RESULTS set to a directory, a failed run's Playwright output (traces, error
# contexts) is copied there.
set -euo pipefail

prefix="${1:-boot-check}"
tag="${2:-local}"
id="${BOOT_CHECK_ID:-local}"
network="boot-check-$id"
database="boot-check-db-$id"
web="boot-check-web-$id"
api="boot-check-api-$id"
engine="boot-check-engine-$id"
traefik="boot-check-traefik-$id"
journeys="boot-check-e2e-$id"
timeout_seconds=60
# Its version is e2e/package.json's @playwright/test, which Renovate moves with it.
playwright=mcr.microsoft.com/playwright:v1.64.1-noble@sha256:2f05f8a734509a7b3f26a912639488ee08f58a7b292d14d62271bcff9038768f
# The season the journeys start from, `season` itself for one league, Brittany: every level of
# championship, in a few seconds. The Makefile and previous-release-check.sh read it here.
journeys_season="2026 --committees 22,29,35,56"
# The local stack's proxy, which is the release of k3s's own Traefik.
traefik_image=$(sed -n 's/^ *image: \(traefik:.*\)$/\1/p' docker/docker-compose.yml)

cleanup() {
  docker rm -fv "$journeys" "$traefik" "$engine" "$api" "$database" "$web" > /dev/null 2>&1 || true
  docker network rm "$network" > /dev/null 2>&1 || true
}
trap cleanup EXIT
cleanup

fail() {
  echo "boot check failed: $1" >&2
  docker logs --tail 80 "$2" >&2 || true
  exit 1
}

# wait_for <container> <url>: the container must stay up and answer 2xx.
wait_for() {
  local elapsed=0
  until docker exec "$1" wget -q -O /dev/null "$2" 2> /dev/null; do
    if [ "$(docker inspect -f '{{.State.Running}}' "$1")" != "true" ]; then
      fail "the container exited during startup" "$1"
    fi
    elapsed=$((elapsed + 1))
    if [ "$elapsed" -ge "$timeout_seconds" ]; then
      fail "no 2xx from $2 after ${timeout_seconds}s" "$1"
    fi
    sleep 1
  done
  echo "$2 answered after ${elapsed}s"
}

# serves_commit <container> <url>: the answer must name the commit the image was built from,
# which is its tag.
serves_commit() {
  docker exec "$1" wget -q -O - "$2" | grep -qF "\"commit\":\"$tag\"" ||
    fail "$2 does not name the commit $tag" "$1"
}

if [ $# -eq 0 ]; then
  trap 'cleanup; scripts/ci/images.sh "$prefix" "$tag" | xargs docker image rm > /dev/null 2>&1 || true' EXIT
  scripts/ci/build-images.sh "$prefix" "$tag"
fi

docker network create "$network" > /dev/null
docker run -d --name "$web" --network "$network" "$prefix/web:$tag" > /dev/null
wait_for "$web" http://127.0.0.1:3000/en
wait_for "$web" http://127.0.0.1:3000/fr
serves_commit "$web" http://127.0.0.1:3000/version.json

# The migrations on an empty database, then the API: ready with it, not ready once it
# stops, alive all along.
docker run -d --name "$database" --network "$network" \
  -e POSTGRES_HOST_AUTH_METHOD=trust -e POSTGRES_DB=boot "$(< scripts/ci/.postgres-image)" > /dev/null
elapsed=0
# Over TCP: while it initialises, the server listens on its Unix socket only.
until docker exec "$database" pg_isready -q -h 127.0.0.1 -U postgres -d boot; do
  elapsed=$((elapsed + 1))
  [ "$elapsed" -lt "$timeout_seconds" ] || fail "PostgreSQL does not start" "$database"
  sleep 1
done
# As on the cluster: nothing to write but /tmp.
docker run --rm --network "$network" --read-only --tmpfs /tmp -e HOME=/tmp \
  -e DATABASE_URL="postgres://postgres@$database:5432/boot" "$prefix/migrate:$tag"
# The season, then the same again, as after a lost answer: it must change nothing.
for said in "Season 2026 written" "Season 2026 exists already"; do
  # shellcheck disable=SC2086 # a year and its options
  logs=$(docker run --rm --network "$network" --read-only --memory 1g \
    -e DATABASE_URL="postgres://bta_engine@$database:5432/boot" \
    "$prefix/engine:$tag" season $journeys_season 2>&1) || { echo "$logs"; exit 1; }
  echo "$logs"
  [[ "$logs" == *"$said"* ]] || { echo "boot check failed: season does not say: $said" >&2; exit 1; }
done
docker run -d --name "$api" --network "$network" \
  -e DATABASE_URL="postgres://bta_api@$database:5432/boot" "$prefix/api:$tag" > /dev/null
wait_for "$api" http://127.0.0.1:4000/api/health/ready
# The whole health check, whose disk may be past its threshold on a full runner.
docker exec "$api" node -e '
  fetch("http://127.0.0.1:4000/api/health").then((answer) => answer.json()).then(({ details }) => {
    const { database, memory, disk } = details;
    const diskRead = disk.status === "up" || /threshold/.test(disk.message);
    process.exit(database.status === "up" && memory.status === "up" && diskRead ? 0 : 1);
  });' || fail "the health check does not read the database, the memory and the disk" "$api"
wait_for "$api" http://127.0.0.1:4000/api/docs
wait_for "$api" http://127.0.0.1:4000/metrics
serves_commit "$api" http://127.0.0.1:4000/api/health/live

if [ "${E2E:-0}" = 1 ]; then
  docker create --name "$traefik" --network "$network" "$traefik_image" \
    --entrypoints.web.address=:80 --providers.file.filename=/routes.yaml > /dev/null
  # Copied in: in CI this runs in a container, whose paths the Docker daemon does not see.
  routes=$(mktemp -d)
  docker/proxy/routes.sh "$web:3000" "$api:4000" infra/k8s/v1/base/security-headers.yaml \
    > "$routes/routes.yaml"
  docker cp -q "$routes/routes.yaml" "$traefik:/routes.yaml"
  rm -r "$routes"
  docker start "$traefik" > /dev/null
  wait_for "$traefik" http://127.0.0.1:80/en
  # Copied in, as the routes are. Kept after it exits, so that a failure's output can be
  # copied out; cleanup removes it.
  status=0
  tar -C e2e --exclude node_modules --exclude test-results -c . |
    docker run -i --name "$journeys" --network "$network" --ipc host -e E2E_BASE_URL="http://$traefik" \
      "$playwright" sh -c "mkdir /e2e && cd /e2e && tar -x && npm ci --no-audit --no-fund --loglevel error && npx playwright test" ||
    status=$?
  if [ "$status" -ne 0 ] && [ -n "${E2E_RESULTS:-}" ]; then
    mkdir -p "$E2E_RESULTS"
    docker cp "$journeys:/e2e/test-results/." "$E2E_RESULTS" || true
  fi
  [ "$status" -eq 0 ] || exit "$status"
fi

docker stop "$database" > /dev/null
ready=$(docker exec "$api" wget -S -q -O /dev/null http://127.0.0.1:4000/api/health/ready 2>&1 || true)
[[ "$ready" == *" 503 "* ]] || fail "ready does not answer 503 without its database" "$api"
wait_for "$api" http://127.0.0.1:4000/api/health/live

# The engine's other command. The image has no wget: its own Python asks.
docker run -d --name "$engine" "$prefix/engine:$tag" > /dev/null
elapsed=0
until health=$(docker exec "$engine" python -c '
import urllib.request
def read(path):
    return urllib.request.urlopen(f"http://127.0.0.1:9100{path}", timeout=5).read().decode()
assert "python_info" in read("/metrics")
print(read("/health"))' 2> /dev/null); do
  elapsed=$((elapsed + 1))
  if [ "$elapsed" -ge "$timeout_seconds" ]; then
    fail "the engine does not answer after ${timeout_seconds}s" "$engine"
  fi
  sleep 1
done
echo "the engine answered after ${elapsed}s: $health"
[[ "$health" == *"\"commit\": \"$tag\""* ]] ||
  fail "the engine does not name the commit $tag" "$engine"
docker stop "$engine" > /dev/null
[ "$(docker inspect -f '{{.State.ExitCode}}' "$engine")" = 0 ] ||
  fail "the engine does not stop when asked" "$engine"

echo "boot check passed"
