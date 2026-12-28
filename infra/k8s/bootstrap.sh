#!/usr/bin/env bash
# Installs Argo CD in a cluster and hands it the root Application, after which Argo CD
# keeps itself and everything else from Git. Runs in the k.sh image, from infra/k8s:
#   infra/k8s/k.sh ./bootstrap.sh              # the lab, following main
#   infra/k8s/k.sh ./bootstrap.sh my-branch    # the lab, following a pushed branch
#   BTA_CLUSTER=staging infra/k8s/k.sh ./bootstrap.sh       # staging, following main
#   BTA_CLUSTER=production infra/k8s/k.sh ./bootstrap.sh    # production, following v0
#
# Run it from a checkout of the branch the cluster follows: Argo CD's version, its values
# and root.yaml are read from the files here, not from that branch.
#
# The cluster is k.sh's BTA_CLUSTER. On production and staging, root renders the apps chart
# with apps/values-<cluster>.yaml on top of its defaults; on the lab, with the defaults
# alone.
#
# Argo CD is installed from the chart rendered by helm template and applied server-side,
# not by helm install: once the argocd Application syncs, Argo CD owns those objects, and
# a Helm release beside it would be a second record of them going stale. Running it again
# is safe: it re-applies the same objects (taking back fields Argo CD has since set, which
# its next sync settles) and moves root to the given revision.
set -euo pipefail

cd "$(dirname "$0")"
revision="${1:-main}"
# Production follows the released site's branch and nothing else: on another, root would
# drop the applications that run it.
if [ "${BTA_CLUSTER:-lab}" = production ]; then
  revision="${1:-v0}"
  [ "$revision" = v0 ] || { echo "bootstrap.sh: production follows v0, not $revision" >&2; exit 2; }
fi
case "${BTA_CLUSTER:-lab}" in
  lab) value_files='[]' ;;
  staging | production) value_files="[\"values-$BTA_CLUSTER.yaml\"]" ;;
  *) echo "bootstrap.sh: BTA_CLUSTER is lab, staging or production" >&2; exit 2 ;;
esac
chart_version=$(sed -n '/^argocd:/,/^[^ ]/s/^  chartVersion: *//p' apps/values.yaml)
[ -n "$chart_version" ] || { echo "bootstrap.sh: no argocd.chartVersion in apps/values.yaml" >&2; exit 1; }

kubectl create namespace argocd --dry-run=client -o yaml | kubectl apply -f -
helm template argocd argo-cd --repo https://argoproj.github.io/argo-helm \
  --version "$chart_version" --namespace argocd -f argocd/values.yaml |
  kubectl apply --server-side --force-conflicts --field-manager=bootstrap -n argocd -f -
kubectl -n argocd rollout status deployment,statefulset --timeout=300s

# The revision and the values files are set every time, the default included, so that a
# run without argument undoes an earlier run on a branch. They are merged into root.yaml before it is
# applied, never patched in after: root.yaml alone renders the apps chart from main with
# the lab's defaults, and Argo CD starts syncing that the moment it exists.
patch=$(printf '{"spec":{"source":{"targetRevision":"%s","helm":{"valueFiles":%s,"parameters":[{"name":"targetRevision","value":"%s"}]}}}}' \
  "$revision" "$value_files" "$revision")
kubectl patch --local -f root.yaml --type merge -p "$patch" -o yaml | kubectl apply -f -
echo "bootstrap.sh: ${BTA_CLUSTER:-lab}, root follows $revision"
