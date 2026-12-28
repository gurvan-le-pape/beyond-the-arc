#!/usr/bin/env bash
# Builds the production images (scripts/ci/images.sh) as <prefix>/<name>:<tag>, the same
# way in CI and locally. Run from the repo root:
#
#   [SENTRY_AUTH_TOKEN=…] scripts/ci/build-images.sh <prefix> <tag>
#
# Without SENTRY_AUTH_TOKEN the source maps of web are not uploaded.
set -euo pipefail

prefix="$1"
# On main it is the commit, which the images name as theirs.
tag="$2"

# A BuildKit secret, never a build arg, which would persist in the pushed image. Under
# $RUNNER_TEMP in CI, which the runner empties after the job.
secrets=$(mktemp -d -p "${RUNNER_TEMP:-${TMPDIR:-/tmp}}")
trap 'rm -rf "$secrets"' EXIT
(umask 077 && printf '%s' "${SENTRY_AUTH_TOKEN:-}" > "$secrets/sentry_auth_token")
docker build -f docker/web/Dockerfile \
  --build-arg "GIT_SHA=$tag" \
  --secret id=sentry_auth_token,src="$secrets/sentry_auth_token" \
  -t "$prefix/web:$tag" .
docker build -f docker/migrate/Dockerfile -t "$prefix/migrate:$tag" .
docker build -f docker/api/Dockerfile --build-arg "GIT_SHA=$tag" -t "$prefix/api:$tag" .
docker build -f docker/engine/Dockerfile --build-arg "GIT_SHA=$tag" -t "$prefix/engine:$tag" .

# Every image is dated by its commit: Argo CD Image Updater deploys the most recently
# built tag on Kubernetes (infra/k8s/apps/templates/image-updater.yaml), and an image
# whose layers all come from the cache keeps the date of the last step that ran, so two
# commits that change no code would be dated alike. SOURCE_DATE_EPOCH sets that date,
# but BuildKit also stamps it on the files WORKDIR and COPY create, so passed to the
# builds above it would miss their cache on every commit. It goes instead to a second
# build per image that adds only a label: same layers, new date.
epoch=$(git log -1 --format=%ct)
for image in $(scripts/ci/images.sh "$prefix" "$tag"); do
  docker build -q --build-arg "IMAGE=$image" \
    --build-arg "SOURCE_DATE_EPOCH=$epoch" --build-arg "REVISION=$tag" \
    -t "$image" - > /dev/null << 'DOCKERFILE'
ARG IMAGE
FROM $IMAGE
ARG REVISION
LABEL org.opencontainers.image.revision=$REVISION
DOCKERFILE
done
