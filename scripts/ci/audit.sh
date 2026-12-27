#!/usr/bin/env bash
# Fails when a package that V1 ships has a known advisory: high or critical for web and
# api, any for the engine, whose advisories carry no level. Development packages are left
# to audit.yml. No answer from the registries fails too: that is not a clean result.
# Run from the repo root, with Python 3.
#
#   scripts/ci/audit.sh [<requirements file of the engine>]
set -euo pipefail

requirements="${1:-apps/engine/requirements.txt}"
failed=0

for app in web api; do
  # `npm audit` fails whenever it finds anything: the counts are the signal.
  report=$(cd "apps/$app" && npm audit --omit=dev --json 2> /dev/null || true)
  found=$(jq -er '.metadata.vulnerabilities | .high + .critical' <<< "$report") || {
    echo "::error::npm audit gave no report for apps/$app: NOT CHECKED. Run the job again."
    failed=1
    continue
  }
  echo "apps/$app: $found high or critical"
  if [ "$found" -gt 0 ]; then
    jq -r '.vulnerabilities[] | select(.severity == "high" or .severity == "critical") | "  \(.name) \(.range): \(.severity)"' <<< "$report"
    echo "::error::apps/$app ships a package with a high advisory."
    failed=1
  fi
done

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
python3 -m venv "$work/venv"
"$work/venv/bin/pip" install --disable-pip-version-check -q -r scripts/ci/requirements-audit.txt
# --disable-pip --no-deps: the file names every package, nothing is to be resolved.
# --cache-dir: it refuses the runners' home, which their group may write.
"$work/venv/bin/pip-audit" --cache-dir "$work/cache" --disable-pip --no-deps --progress-spinner off -r "$requirements" || {
  echo "::error::pip-audit refuses $requirements, or got no answer."
  failed=1
}

exit "$failed"
