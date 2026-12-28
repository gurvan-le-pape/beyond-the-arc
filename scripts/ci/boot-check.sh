#!/usr/bin/env bash
# Starts the production images against a migrated PostgreSQL and checks that they
# answer. Lint, tests and the application builds run with dev dependencies and never
# start anything, so they miss a crash at startup and a package or a file an image does
# not ship. Run from the repo root:
#
#   scripts/ci/boot-check.sh [<image-prefix> <tag>]
#
# With arguments it checks the images scripts/ci/images.sh names for <image-prefix> and
# <tag>, which must exist. Without, it builds them first (scripts/ci/build-images.sh) and
# removes them afterwards.
#
# With E2E=1 it also runs the end-to-end journeys in e2e/: the database gets one league's
# season (scripts.e2e_seed in the scheduler image) before the backend starts, so no cache
# holds an empty answer, and Playwright runs on the same network once both answer.
# NEXT_PUBLIC_API_URL must then name the API URL the frontend image was built with. V1's
# journeys (e2e/v1) run too, through Traefik with the headers of its cluster.
# With E2E_RESULTS set to a directory, a failed run's Playwright output (traces, error
# contexts) is copied there.
set -euo pipefail

prefix="${1:-boot-check}"
tag="${2:-local}"
id="${BOOT_CHECK_ID:-local}"
network="boot-check-$id"
database="boot-check-db-$id"
app="boot-check-app-$id"
web="boot-check-web-$id"
v1_web="boot-check-v1-web-$id"
v1_api="boot-check-v1-api-$id"
v1_database="boot-check-v1-db-$id"
v1_engine="boot-check-v1-engine-$id"
v1_traefik="boot-check-v1-traefik-$id"
journeys="boot-check-e2e-$id"
v1_journeys="boot-check-v1-e2e-$id"
database_url="postgres://postgres:boot@$database:5432/boot"
timeout_seconds=60
# Its version is e2e/package.json's @playwright/test, which Renovate moves with it.
playwright=mcr.microsoft.com/playwright:v1.64.1-noble@sha256:2f05f8a734509a7b3f26a912639488ee08f58a7b292d14d62271bcff9038768f
# The release of k3s's own Traefik (infra/k8s/lab/cluster.yaml).
traefik=traefik:v3.7.15@sha256:0f6150202bc1fed72a7bd2107460eaa510e5b8a905f3fdb5b84f2c8619c33368

# traefik_routes: V1 as its cluster routes it, with the headers of the cluster's own file.
traefik_routes() {
  cat << YAML
http:
  routers:
    api: { rule: "PathPrefix(\`/api\`)", service: api, middlewares: [security-headers] }
    web: { rule: "PathPrefix(\`/\`)", service: web, middlewares: [security-headers] }
  services:
    api: { loadBalancer: { servers: [{ url: "http://$v1_api:4000" }] } }
    web: { loadBalancer: { servers: [{ url: "http://$v1_web:3000" }] } }
  middlewares:
    security-headers:
$(sed -e '1,/^spec:/d' -e 's/^/    /' infra/k8s/v1/base/security-headers.yaml)
YAML
}

cleanup() {
  docker rm -fv "$v1_journeys" "$journeys" "$v1_traefik" "$v1_engine" "$v1_api" "$v1_database" "$v1_web" "$web" "$app" "$database" > /dev/null 2>&1 || true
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
# which is its tag, without the `v0-` of an image built on v0.
serves_commit() {
  docker exec "$1" wget -q -O - "$2" | grep -qF "\"commit\":\"${tag#v0-}\"" ||
    fail "$2 does not name the commit ${tag#v0-}" "$1"
}

# run_journeys <container> <command> <docker run argument>...: runs e2e/ on the network.
# Copied in rather than mounted: in CI this runs in a container, whose paths the Docker
# daemon does not see. Kept after it exits, so that a failure's output can be copied out;
# cleanup removes it.
run_journeys() {
  local container="$1" command="$2" status=0
  shift 2
  tar -C e2e --exclude node_modules --exclude test-results -c . |
    docker run -i --name "$container" --network "$network" --ipc host "$@" \
      "$playwright" sh -c "mkdir /e2e && cd /e2e && tar -x && npm ci --no-audit --no-fund --loglevel error && $command" ||
    status=$?
  if [ "$status" -ne 0 ] && [ -n "${E2E_RESULTS:-}" ]; then
    mkdir -p "$E2E_RESULTS"
    docker cp "$container:/e2e/test-results/." "$E2E_RESULTS" || true
  fi
  [ "$status" -eq 0 ] || exit "$status"
}

if [ $# -eq 0 ]; then
  trap 'cleanup; scripts/ci/images.sh "$prefix" "$tag" | xargs docker image rm > /dev/null 2>&1 || true' EXIT
  export NEXT_PUBLIC_API_URL=https://boot-check.invalid/api
  FRONTEND_URL=https://boot-check.invalid scripts/ci/build-images.sh "$prefix" "$tag"
fi

e2e="${E2E:-0}"
if [ "$e2e" = 1 ] && [ -z "${NEXT_PUBLIC_API_URL:-}" ]; then
  echo "::error::E2E=1 needs NEXT_PUBLIC_API_URL, the API URL the frontend was built with."
  exit 1
fi

docker network create "$network" > /dev/null
docker run -d --name "$database" --network "$network" \
  -e POSTGRES_PASSWORD=boot -e POSTGRES_DB=boot "$(< scripts/ci/.postgres-image)" > /dev/null

# Over TCP: during initialisation the server listens on its Unix socket only.
elapsed=0
until docker exec "$database" pg_isready -q -h 127.0.0.1 -U postgres -d boot; do
  elapsed=$((elapsed + 1))
  if [ "$elapsed" -ge "$timeout_seconds" ]; then
    fail "database not ready" "$database"
  fi
  sleep 1
done

docker run --rm --network "$network" -e DATABASE_URL="$database_url" "$prefix/backend-migrate:$tag"

# Imports every module and dependency; running it would set up a whole season.
docker run --rm --network "$network" -e DATABASE_URL="$database_url" "$prefix/scheduler:$tag" \
  python -c "import run_scheduler"

if [ "$e2e" = 1 ]; then
  docker run --rm --network "$network" -e DATABASE_URL="$database_url" "$prefix/scheduler:$tag" \
    python -m scripts.e2e_seed
fi

docker run -d --name "$app" --network "$network" \
  -e NODE_ENV=production -e DATABASE_URL="$database_url" \
  -e FRONTEND_URL=https://boot-check.invalid "$prefix/backend:$tag" > /dev/null
# Liveness rather than the full health check, whose disk threshold would depend on the
# runner. It touches no database; the second request goes through the Prisma client,
# whose runtime files the prod stage strips by hand.
wait_for "$app" http://127.0.0.1:4000/api/health/live
wait_for "$app" http://127.0.0.1:4000/api/leagues
serves_commit "$app" http://127.0.0.1:4000/api/health/live

docker run -d --name "$web" --network "$network" \
  -e INTERNAL_API_URL="http://$app:4000/api" "$prefix/frontend:$tag" > /dev/null
wait_for "$web" http://127.0.0.1:3000/en
wait_for "$web" http://127.0.0.1:3000/fr/organizations/leagues
serves_commit "$web" http://127.0.0.1:3000/version.json

docker run -d --name "$v1_web" --network "$network" "$prefix/web:$tag" > /dev/null
wait_for "$v1_web" http://127.0.0.1:3000/en
wait_for "$v1_web" http://127.0.0.1:3000/fr
serves_commit "$v1_web" http://127.0.0.1:3000/version.json

# The API on an empty database of its own: ready with it, not ready once it stops, alive
# all along.
docker run -d --name "$v1_database" --network "$network" \
  -e POSTGRES_PASSWORD=boot -e POSTGRES_DB=boot "$(< scripts/ci/.postgres-image)" > /dev/null
docker run -d --name "$v1_api" --network "$network" \
  -e DATABASE_URL="postgres://postgres:boot@$v1_database:5432/boot" "$prefix/api:$tag" > /dev/null
wait_for "$v1_api" http://127.0.0.1:4000/api/health/ready
# The whole health check, whose disk may be past its threshold on a full runner.
docker exec "$v1_api" node -e '
  fetch("http://127.0.0.1:4000/api/health").then((answer) => answer.json()).then(({ details }) => {
    const { database, memory, disk } = details;
    const diskRead = disk.status === "up" || /threshold/.test(disk.message);
    process.exit(database.status === "up" && memory.status === "up" && diskRead ? 0 : 1);
  });' || fail "the health check does not read the database, the memory and the disk" "$v1_api"
wait_for "$v1_api" http://127.0.0.1:4000/api/docs
wait_for "$v1_api" http://127.0.0.1:4000/metrics
serves_commit "$v1_api" http://127.0.0.1:4000/api/health/live

if [ "$e2e" = 1 ]; then
  docker create --name "$v1_traefik" --network "$network" "$traefik" \
    --entrypoints.web.address=:80 --providers.file.filename=/routes.yaml > /dev/null
  # Copied in: in CI this runs in a container, whose paths the Docker daemon does not see.
  routes=$(mktemp -d)
  traefik_routes > "$routes/routes.yaml"
  docker cp -q "$routes/routes.yaml" "$v1_traefik:/routes.yaml"
  rm -r "$routes"
  docker start "$v1_traefik" > /dev/null
  wait_for "$v1_traefik" http://127.0.0.1:80/en
  # Without the API addresses of the old site's journeys, which would answer for V1's API.
  run_journeys "$v1_journeys" "npx playwright test -c playwright.v1.config.ts" \
    -e E2E_BASE_URL="http://$v1_traefik"
fi

docker stop "$v1_database" > /dev/null
ready=$(docker exec "$v1_api" wget -S -q -O /dev/null http://127.0.0.1:4000/api/health/ready 2>&1 || true)
[[ "$ready" == *" 503 "* ]] || fail "ready does not answer 503 without its database" "$v1_api"
wait_for "$v1_api" http://127.0.0.1:4000/api/health/live

# The engine's two commands. The image has no wget: its own Python asks.
docker run --rm "$prefix/engine:$tag" season
docker run -d --name "$v1_engine" "$prefix/engine:$tag" > /dev/null
elapsed=0
until health=$(docker exec "$v1_engine" python -c '
import urllib.request
def read(path):
    return urllib.request.urlopen(f"http://127.0.0.1:9100{path}", timeout=5).read().decode()
assert "python_info" in read("/metrics")
print(read("/health"))' 2> /dev/null); do
  elapsed=$((elapsed + 1))
  if [ "$elapsed" -ge "$timeout_seconds" ]; then
    fail "the engine does not answer after ${timeout_seconds}s" "$v1_engine"
  fi
  sleep 1
done
echo "the engine answered after ${elapsed}s: $health"
[[ "$health" == *"\"commit\": \"${tag#v0-}\""* ]] ||
  fail "the engine does not name the commit ${tag#v0-}" "$v1_engine"
docker stop "$v1_engine" > /dev/null
[ "$(docker inspect -f '{{.State.ExitCode}}' "$v1_engine")" = 0 ] ||
  fail "the engine does not stop when asked" "$v1_engine"

echo "boot check passed"

[ "$e2e" = 0 ] || run_journeys "$journeys" "npx playwright test" -e E2E_BASE_URL="http://$web:3000" \
  -e E2E_PUBLIC_API_URL="$NEXT_PUBLIC_API_URL" -e E2E_API_URL="http://$app:4000/api"
