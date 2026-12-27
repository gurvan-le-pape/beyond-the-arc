#!/usr/bin/env bash
# Fails when SonarQube Cloud holds an open finding: on a pull request, one that it adds;
# on main, any.
#
#   scripts/ci/sonar-findings.sh pr <number> <head commit>
#   scripts/ci/sonar-findings.sh main <commit>
#
# Only findings count: bugs, weaknesses, code smells and hotspots left to review. The
# coverage of new lines does not.
#
# When Sonar has not answered after WAIT seconds, this warns and exits 0: an outage
# elsewhere must not turn the gate red. That is not a clean result, only "No open Sonar
# finding." is, and nothing is merged on it: run the job again.
#
# REPORT is the file the scan leaves, which names Sonar's task. The analysis is listed
# before its findings can be searched: only the end of the task says they can. Without
# a scan (WAIT=0), an earlier analysis of the commit counts; without its file, nothing does.
set -euo pipefail

api="${SONAR_API:-https://sonarcloud.io/api}"
key=gurvan-le-pape_beyond-the-arc
wait="${WAIT:-300}"
task=$(sed -n 's/^ceTaskId=//p' "${REPORT:-.scannerwork/report-task.txt}" 2> /dev/null || true)

get() {
  curl -sf -m 20 ${SONAR_TOKEN:+-H "Authorization: Bearer $SONAR_TOKEN"} "$api/$1"
}

not_checked() {
  echo "::warning::$1 Findings NOT CHECKED: this is not a clean result."
  exit 0
}

# analysed: the last commit Sonar has read.
case "${1:-}" in
  pr)
    number="$2" commit="$3" scope="pullRequest=$2"
    analysed() {
      get "project_pull_requests/list?project=$key" |
        jq -r --arg number "$number" '.pullRequests[] | select(.key == $number) | .commit.sha'
    }
    ;;
  main)
    commit="$2" scope="branch=main"
    analysed() {
      get "project_analyses/search?project=$key&branch=main&ps=1" | jq -r '.analyses[0].revision'
    }
    ;;
  *)
    echo "usage: sonar-findings.sh pr <number> <commit> | main <commit>" >&2
    exit 2
    ;;
esac

[ -n "$task" ] || [ "$wait" -eq 0 ] || not_checked "The scan left no task to wait for."
while [ -n "$task" ]; do
  case "$(get "ce/task?id=$task" | jq -r .task.status || true)" in
    SUCCESS) break ;;
    FAILED | CANCELED) not_checked "Sonar could not analyse ${commit:0:12}." ;;
  esac
  [ "$SECONDS" -lt "$wait" ] || not_checked "Sonar is not done with ${commit:0:12} after $wait s."
  sleep 5
done
until [ "$(analysed || true)" = "$commit" ]; do
  [ "$SECONDS" -lt "$wait" ] || not_checked "Sonar has no analysis of ${commit:0:12} after $wait s."
  sleep 10
done

issues=$(get "issues/search?componentKeys=$key&$scope&resolved=false&ps=100") ||
  not_checked "Sonar did not answer."
hotspots=$(get "hotspots/search?projectKey=$key&$scope&status=TO_REVIEW&ps=100") ||
  not_checked "Sonar did not answer."

# An answer without a count is no answer.
open=$(jq -er '.total | numbers' <<< "$issues") || not_checked "Sonar's answer cannot be read."
to_review=$(jq -er '.paging.total | numbers' <<< "$hotspots") || not_checked "Sonar's answer cannot be read."
total=$((open + to_review))
place='"\(.component | sub("^[^:]*:"; "")):\(.line // 1)  \(.message)'
jq -r ".issues[] | $place  (\\(.rule))\"" <<< "$issues"
jq -r ".hotspots[] | $place  (to review)\"" <<< "$hotspots"
if [ "$total" -gt 0 ]; then
  echo "::error::$total open Sonar finding(s). Fix them."
  exit 1
fi
echo "No open Sonar finding."
