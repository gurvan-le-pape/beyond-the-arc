#!/usr/bin/env bash
# Fails when what it reads on its input holds something shaped like a secret, which it
# does not print. For the commits of a pull request, one by one, so that a secret taken
# out by a later commit is still found:
#
#   git log -p --cc <base>..HEAD | scripts/ci/secret-scan.sh
set -euo pipefail

gitleaks=ghcr.io/gitleaks/gitleaks:v8.30.1@sha256:c00b6bd0aeb3071cbcb79009cb16a60dd9e0a7c60e2be9ab65d25e6bc8abbb7f

# Sealed values (kubeseal's, which start with the length of an RSA key) are meant to be
# public; nothing else may be on the line. As a variable: a runner is itself a container, whose files a mount would not find.
config='[extend]
useDefault = true
[[allowlists]]
regexTarget = "line"
regexes = ["""(?m)^[+ -]*[A-Za-z0-9_.-]+: Ag[A-D][A-Za-z0-9+/=]{300,}[ \t]*$"""]'

work=$(mktemp)
trap 'rm -f "$work"' EXIT
cat > "$work"
[ -s "$work" ] || {
  echo "::error::Nothing to read: the commits were not scanned."
  exit 1
}

docker run --rm -i --network none -e GITLEAKS_CONFIG_TOML="$config" "$gitleaks" stdin --no-banner --no-color --redact --verbose < "$work" || {
  echo "::error::A secret was found, or the scan failed. Revoke a real one first: the repository is public."
  exit 1
}
