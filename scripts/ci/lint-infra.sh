#!/usr/bin/env bash
# Lints the workflows (actionlint, zizmor), the shell scripts (shellcheck), the
# Terraform stacks (fmt, validate), the Ansible code (ansible-lint, syntax check) and the
# Kubernetes manifests (kubeconform).
# Every linter runs even if an earlier one failed. Run from the repo root.
#
# The files are copied into each container instead of mounted: a CI runner is itself
# a container, so its paths mean nothing to the Docker daemon, and its volumes hold
# the Docker socket and the runner's credentials. No linter gets a network.
set -euo pipefail

actionlint=rhysd/actionlint:1.7.12@sha256:b1934ee5f1c509618f2508e6eb47ee0d3520686341fec936f3b79331f9315667
shellcheck=koalaman/shellcheck:v0.11.0@sha256:61862eba1fcf09a484ebcc6feea46f1782532571a34ed51fedf90dd25f925a8d
zizmor=ghcr.io/zizmorcore/zizmor:1.33.1@sha256:ecd3ffe6158de1322e05a044ed43749bee12b1dccb7e1a7859bc6ac4b2a1c516

mapfile -t workflows < <(git ls-files '.github/workflows/*.yml')
mapfile -t scripts < <(git ls-files '*.sh')
failed=0
container=""
trap '[ -z "$container" ] || docker rm -fv "$container" > /dev/null' EXIT

# run <name> <pathspec>... -- <docker create argument>...: copies the tracked files under
# the pathspecs into a new container at /repo and runs it.
run() {
  local name="$1" paths=()
  shift
  while [ "$1" != "--" ]; do
    paths+=("$1")
    shift
  done
  shift
  echo "== $name"
  container=$(docker create "$@")
  git ls-files -z -- "${paths[@]}" |
    tar --null -T - --transform 's,^,repo/,' -cf - |
    docker cp -q - "$container:/"
  docker start -a "$container" || failed=1
  docker rm -fv "$container" > /dev/null
  container=""
}

# image <tag> <docker build argument>...: builds it unless this machine already has it. Every
# file its Dockerfile copies, and every argument that may change, must count in the tag, or a
# change to one would go unseen.
image() {
  docker image inspect "$1" > /dev/null 2>&1 || docker build -q -t "$@" > /dev/null
}

linted=(.github "${scripts[@]}")
run actionlint "${linted[@]}" -- --network none -w /repo "$actionlint" \
  -color=false -config-file .github/actionlint.yaml "${workflows[@]}"
run shellcheck "${linted[@]}" -- --network none -w /repo "$shellcheck" "${scripts[@]}"
# Offline: no token, and no failure when GitHub is down. Low findings are style hints,
# left out.
run zizmor "${linted[@]}" -- --network none -w /repo "$zizmor" \
  --offline --no-progress --min-severity medium .github

# Terraform runs in the image tf.sh uses locally. Unlike the linters above it gets a
# network: init downloads the providers, checked against the committed lock files.
# -backend=false: no state, no credentials.
# shellcheck disable=SC2016 # expanded by the container's shell
run terraform infra/terraform -- --entrypoint sh -w /repo "$(< infra/terraform/.terraform-image)" -c '
  terraform fmt -check -recursive -diff -no-color infra/terraform || exit 1
  for stack in infra/terraform/*/; do
    echo "-- $stack"
    terraform -chdir="$stack" init -backend=false -lockfile=readonly -input=false -no-color > /dev/null &&
      terraform -chdir="$stack" validate -no-color || exit 1
  done'

# Ansible runs in the image of ansible.sh, with another user. Building it needs a network (pip,
# checked against the hashes in requirements.txt); the lint itself has none.
ansible_image="bta-ansible-lint:$(cat infra/ansible/Dockerfile infra/ansible/requirements.txt infra/ansible/requirements.yml |
  sha256sum | cut -c1-12)"
if image "$ansible_image" --build-arg UID=0 infra/ansible; then
  # shellcheck disable=SC2016 # expanded by the container's shell
  run ansible infra/ansible -- --network none -e ANSIBLE_CONFIG=/repo/infra/ansible/ansible.cfg \
    -w /repo/infra/ansible "$ansible_image" sh -c '
    ansible-lint --nocolor || exit 1
    for playbook in playbooks/*.yml; do
      ansible-playbook --syntax-check "$playbook" || exit 1
    done'
else
  echo "== ansible: the image did not build"
  failed=1
fi

# The Kubernetes manifests run through kubeconform in the image of k.sh. Both
# the build and the validation need a network: the binaries, then the schemas at the
# commit validate.sh pins. docker/config goes in too: infra/k8s/observability builds its
# ConfigMaps from production's files there.
k8s_image="bta-k8s:$(sha256sum < infra/k8s/Dockerfile | cut -c1-12)"
if image "$k8s_image" infra/k8s; then
  run kubernetes infra/k8s docker/config -- -w /repo/infra/k8s "$k8s_image" ./validate.sh
else
  echo "== kubernetes: the image did not build"
  failed=1
fi

exit "$failed"
