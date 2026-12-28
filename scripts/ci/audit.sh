#!/usr/bin/env bash
# Fails when a package that V1 ships has a known advisory: high or critical for web, api and
# migrate, any for the engine, whose advisories carry no level. Development packages are left
# to audit.yml. No answer from the registries fails too: that is not a clean result.
# Run from the repo root, with Python 3.
#
#   scripts/ci/audit.sh [<requirements file of the engine>]
#   scripts/ci/audit.sh python <requirements file>...        these files alone
set -euo pipefail

apps=(web api migrate)
if [ "${1:-}" = python ]; then
  apps=()
  shift
  [ $# -gt 0 ] || { echo "::error::No requirements file: NOT CHECKED."; exit 1; }
fi
[ $# -gt 0 ] || set -- apps/engine/requirements.txt
failed=0
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

for app in "${apps[@]}"; do
  folder="apps/$app"
  if [ "$app" = migrate ]; then
    # What that image installs of the packages of apps/api.
    folder="$work/migrate"
    mkdir "$folder"
    cp apps/api/package.json apps/api/package-lock.json apps/api/prisma/only-cli.sh "$folder"
    (cd "$folder" && ./only-cli.sh && npm install --package-lock-only --no-audit) > /dev/null 2>&1 || true
  fi
  # `npm audit` fails whenever it finds anything: the counts are the signal.
  report=$(cd "$folder" && npm audit --omit=dev --json 2> /dev/null || true)
  found=$(jq -er '.metadata.vulnerabilities | .high + .critical' <<< "$report") || {
    echo "::error::npm audit gave no report for $app: NOT CHECKED. Run the job again."
    failed=1
    continue
  }
  echo "$app: $found high or critical"
  if [ "$found" -gt 0 ]; then
    jq -r '.vulnerabilities[] | select(.severity == "high" or .severity == "critical") | "  \(.name) \(.range): \(.severity)"' <<< "$report"
    echo "::error::$app ships a package with a high advisory."
    failed=1
  fi
done

python3 -m venv "$work/venv"
"$work/venv/bin/pip" install --disable-pip-version-check -q -r scripts/ci/requirements-audit.txt
# --disable-pip --no-deps: the file names every package, nothing is to be resolved.
# --cache-dir: it refuses the runners' home, which their group may write.
for file in "$@"; do
  "$work/venv/bin/pip-audit" --cache-dir "$work/cache" --disable-pip --no-deps --progress-spinner off -r "$file" || {
    echo "::error::pip-audit refuses $file, or got no answer."
    failed=1
  }
done

exit "$failed"
