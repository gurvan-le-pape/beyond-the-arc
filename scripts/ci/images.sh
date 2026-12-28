#!/usr/bin/env bash
# The production images, one per line: their names, or with arguments their references.
# Every script and workflow that handles all of them reads this list. Run from the repo
# root:
#
#   scripts/ci/images.sh                  web, api, …
#   scripts/ci/images.sh <prefix> <tag>   <prefix>/web:<tag>, …
set -euo pipefail

for name in web api engine; do
  if [ $# -eq 2 ]; then
    echo "$1/$name:$2"
  else
    echo "$name"
  fi
done
