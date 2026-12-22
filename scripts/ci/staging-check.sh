#!/usr/bin/env bash
# Checks a commit on staging, before production may take it (docs/adr/0007): waits until
# staging serves it, then runs the end-to-end journeys against it. Run from the repo root:
#
#   E2E_ACCESS_CLIENT_ID=… E2E_ACCESS_CLIENT_SECRET=… scripts/ci/staging-check.sh <commit sha>
#
# The two variables are the Cloudflare Access service token bta-staging-ci. They reach curl
# on its standard input and the container by name, so neither shows in a process list.
set -euo pipefail

sha="$1"
site="${STAGING_URL:-https://staging.beyondthearc.app}"
: "${E2E_ACCESS_CLIENT_ID:?}" "${E2E_ACCESS_CLIENT_SECRET:?}"
export E2E_ACCESS_CLIENT_ID E2E_ACCESS_CLIENT_SECRET
# Image Updater looks every two minutes; then the migration and the rolling update.
timeout_seconds=1200
# In a row: during a rolling update the old pod and the new one both answer.
answers_needed=5

# commit_at <path>: the commit named there, or nothing.
commit_at() {
  printf 'CF-Access-Client-Id: %s\nCF-Access-Client-Secret: %s\n' \
    "$E2E_ACCESS_CLIENT_ID" "$E2E_ACCESS_CLIENT_SECRET" |
    curl -sf --max-time 10 -H @- "$site$1" 2> /dev/null |
    sed -n 's/.*"commit":"\([^"]*\)".*/\1/p'
}

answers=0
backend="" frontend=""
until [ "$answers" -ge "$answers_needed" ]; do
  if [ "$SECONDS" -ge "$timeout_seconds" ]; then
    echo "::error::After $((timeout_seconds / 60)) minutes staging serves backend ${backend:-(no answer)} and frontend ${frontend:-(no answer)}, not $sha."
    exit 1
  fi
  backend=$(commit_at /api/health/live) || true
  frontend=$(commit_at /version.json) || true
  if [ "$backend" = "$sha" ] && [ "$frontend" = "$sha" ]; then
    answers=$((answers + 1))
    sleep 2
  else
    answers=0
    sleep 10
  fi
done
echo "staging serves $sha after ${SECONDS}s"

# The Playwright image boot-check.sh pins. The files are copied in: in CI this runs in a
# container, whose paths the Docker daemon does not see.
playwright=$(sed -n 's/^playwright=//p' scripts/ci/boot-check.sh)
tar -C e2e --exclude node_modules --exclude test-results -c . |
  docker run --rm -i --ipc host -e E2E_BASE_URL="$site" \
    -e E2E_ACCESS_CLIENT_ID -e E2E_ACCESS_CLIENT_SECRET "$playwright" \
    sh -c 'mkdir /e2e && cd /e2e && tar -x && npm ci --no-audit --no-fund --loglevel error && npx playwright test'
