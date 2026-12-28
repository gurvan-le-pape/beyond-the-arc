#!/usr/bin/env bash
# Lists the dependency updates Renovate would propose, grouped as renovate.json groups
# them, in the run summary. Run from the repo root. It changes nothing: Renovate runs on
# a copy of the tracked files, and has no Docker socket.
#
# RENOVATE_GITHUB_COM_TOKEN only reads the tags of public actions. Without it, they are not
# looked up and the script fails, rather than call them up to date.
set -euo pipefail

renovate=ghcr.io/renovatebot/renovate:44.263.1@sha256:0efa7b743c52015c08a5bd2bb98fbc16f735a4e684a45526c622eddce00be909

work=$(mktemp -d)
container=""
trap 'rm -rf "$work"; [ -z "$container" ] || docker rm -fv "$container" > /dev/null' EXIT

# The tree is copied, not mounted: a CI runner is itself a container, so its paths mean
# nothing to the Docker daemon.
container=$(docker create -w /tmp/repo -e RENOVATE_GITHUB_COM_TOKEN \
  -e LOG_LEVEL=warn -e RENOVATE_REPORT_TYPE=file -e RENOVATE_REPORT_PATH=/tmp/report.json \
  "$renovate" --platform=local --dry-run=lookup)
git ls-files -z | tar --null -T - --owner=12021 --group=0 --mode=u+rwX --transform 's,^,repo/,' -cf - |
  docker cp -q - "$container:/tmp"
docker start -a "$container"
docker cp -q "$container:/tmp/report.json" "$work/report.json"

report="$work/report.json"
jq -e '[.repositories[].packageFiles[][].deps[]] | length > 0' "$report" > /dev/null || {
  echo "::error::Renovate found no dependency."
  exit 1
}

# What was read of each app, so that an app without an update is known to have been looked at.
read=$(jq '[ .repositories[].packageFiles[][] | .packageFile as $file | .deps[]
    | {app: ($file | capture("^(?<kind>apps|docker)/(?<app>web|api|engine)/")), name: .depName} ] as $deps
  | [ "web", "api", "engine" | . as $app
      | { app: $app,
          packages: ([$deps[] | select(.app == {kind: "apps", app: $app}) | .name] | unique | length),
          images: ([$deps[] | select(.app == {kind: "docker", app: $app}) | .name] | unique | length) } ]' "$report")
unread=$(jq -r '.[] | select(.packages == 0 or .images == 0) | .app' <<< "$read")
if [ -n "$unread" ]; then
  echo "::error::Renovate read no package or no image of: ${unread//$'\n'/, }"
  exit 1
fi

# `pendingChecks`: Renovate could not see that the release is 7 days old, because it is
# not, or because its registry gives no date. A security fix does not wait: Renovate gives
# it a branch of its own, whose name ends in -vulnerability.
jq -r --argjson read "$read" '
  # The digest of an image. What npm gives is the hash of an archive, which nobody pins.
  def digest: select(startswith("sha256:")) | ltrimstr("sha256:")[0:12];
  [ .repositories[].packageFiles | to_entries[] | .value[] | .packageFile as $file
    | .deps[] | . as $dep | .updates[]?
    | (.branchName | endswith("-vulnerability")) as $security
    | { group: (.branchName | ltrimstr("renovate/")), $security, major: (.updateType == "major"), name: $dep.depName, file: $file,
        from: ([$dep.lockedVersion // $dep.currentVersion // $dep.currentValue, ($dep.currentDigest // empty | digest)]
          | map(select(.)) | join(" @ ")),
        to: ([.newVersion // .newValue, (.newDigest // empty | digest)] | map(select(.)) | join(" @ ")),
        type: .updateType, wait: (if $security then "none" elif .pendingChecks then "to check" else "over" end) } ] | unique as $all
  | def table: "| dependency | file | from | to | type | 7-day wait |\n|---|---|---|---|---|---|\n"
      + (map("| \(.name) | \(.file) | \(.from) | \(.to) | \(.type) | \(.wait) |") | join("\n")) + "\n";
  ($all | map(select(.security))) as $fixes
  | ($all | map(select((.security or .major) | not))) as $minor
  | "## Updates Renovate would propose\n",
  "`to check`: Renovate could not see 7 days since the release. Look at its date before taking it.\n",
  ($fixes | select(length > 0) | "### Security fixes, the same day (\(length))\n\n\(table)"),
  ($read[] | . as $app | ($minor | map(select(.group == $app.app)))
    | "### \($app.app) (\(length))\n\nRead: packages \($app.packages), base images \($app.images).\($fixes | map(select(.file | test("^(apps|docker)/\($app.app)/"))) | length | if . > 0 then " Security fixes above: \(.)." else "" end)\n",
      (select(length > 0) | table)),
  ($minor | map(select(.group | IN($read[].app) | not)) | group_by(.group)[] | "### \(.[0].group) (\(length))\n\n\(table)"),
  ($all | map(select(.major and (.security | not))) | select(length > 0) | "### Major versions, on request (\(length))\n\n\(table)")
' "$report" > "$work/summary.md"
cat "$work/summary.md"
[ -z "${GITHUB_STEP_SUMMARY:-}" ] || cat "$work/summary.md" >> "$GITHUB_STEP_SUMMARY"

skipped=$(jq -r '.repositories[].packageFiles | to_entries[] | .key as $m | .value[] | .packageFile as $f | .deps[]
  | select(.skipReason == "github-token-required" or ((.warnings // []) | length > 0))
  | "\($m) \($f) \(.depName): \(.skipReason // .warnings[0].message)"' "$report")
if [ -n "$skipped" ]; then
  echo "$skipped"
  echo "::error::Some dependencies could not be looked up."
  exit 1
fi
