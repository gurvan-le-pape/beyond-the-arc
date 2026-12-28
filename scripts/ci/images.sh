#!/usr/bin/env bash
# The production images, one per line: their names, or with arguments their references.
# Every script and workflow that handles all of them reads this list. Run from the repo
# root:
#
# `migrate` comes first, so that no cluster can see new code before its migrations.
#
#   scripts/ci/images.sh                  migrate, web, …
#   scripts/ci/images.sh <prefix> <tag>   <prefix>/migrate:<tag>, …
set -euo pipefail

for name in migrate web api engine; do
  if [ $# -eq 2 ]; then
    echo "$1/$name:$2"
  else
    echo "$name"
  fi
done
