#!/usr/bin/env bash
# A server's Kubernetes API, from the maintainer's machine:
#   infra/k8s/tunnel.sh up|down|check|kubeconfig                        # production
#   BTA_CLUSTER=staging infra/k8s/tunnel.sh up|down|check|kubeconfig
#
# k3s's API listens on the host's port 6443, which the Hetzner firewall does not open. `up`
# forwards a local port to it over SSH, 127.0.0.1:16443 for production and :16444 for
# staging, as the `ansible` user, in the background, through a control socket that `down`
# and `check` use. `kubeconfig` copies the host's admin kubeconfig to
# ~/.config/bta-k8s/<cluster>.kubeconfig (mode 0600), pointed at the tunnel and renamed
# from k3s's `default` to bta-prod or bta-staging, which is what `BTA_CLUSTER=<cluster>
# k.sh ...` reads. It holds the cluster's admin credentials.
#
# Runs on the machine itself, not in the k.sh image: ssh needs the keys and
# ~/.ssh/config's Host entries, which give the hosts their addresses.
set -euo pipefail

cluster="${BTA_CLUSTER:-production}"
case "$cluster" in
  production) name=bta-prod port=16443 ;;
  staging) name=bta-staging port=16444 ;;
  *) echo "tunnel.sh: BTA_CLUSTER is staging or production, not $cluster" >&2; exit 2 ;;
esac
host="ansible@$name-k3s"
state="${XDG_CONFIG_HOME:-$HOME/.config}/bta-k8s"
cache="${XDG_CACHE_HOME:-$HOME/.cache}/bta-k8s"
socket="$cache/$cluster-tunnel.sock"
kubeconfig="$state/$cluster.kubeconfig"
mkdir -p "$state" "$cache"

case "${1:-}" in
  up)
    if ssh -S "$socket" -O check "$host" 2> /dev/null; then
      echo "tunnel.sh: already up on 127.0.0.1:$port"
      exit 0
    fi
    ssh -f -N -M -S "$socket" -o ExitOnForwardFailure=yes -o ServerAliveInterval=30 \
      -L "127.0.0.1:$port:127.0.0.1:6443" "$host"
    echo "tunnel.sh: up on 127.0.0.1:$port"
    ;;
  down)
    ssh -S "$socket" -O exit "$host" 2> /dev/null || true
    echo "tunnel.sh: down"
    ;;
  check)
    ssh -S "$socket" -O check "$host"
    ;;
  kubeconfig)
    umask 077
    ssh "$host" sudo cat /etc/rancher/k3s/k3s.yaml |
      sed -e "s#https://127.0.0.1:6443#https://127.0.0.1:$port#" -e "s/: default\$/: $name/" \
        > "$kubeconfig.new"
    grep -q "server: https://127.0.0.1:$port" "$kubeconfig.new" ||
      { echo "tunnel.sh: the host's kubeconfig has no server line to point at the tunnel" >&2; exit 1; }
    mv "$kubeconfig.new" "$kubeconfig"
    echo "tunnel.sh: wrote $kubeconfig"
    ;;
  *)
    echo "usage: tunnel.sh up|down|check|kubeconfig" >&2
    exit 2
    ;;
esac
