# Ansible

Configures the servers Terraform imports (`../terraform/hetzner`): everything on a
host outside the containers and outside the deploy.

| Group | Host | Role in the platform | Connects as |
|---|---|---|---|
| `k3s` | `bta-prod-k3s` (CX33) | production | `ansible`, with sudo |
| `k3s` | `bta-staging-k3s` (CX23) | staging ([ADR 0007](../../docs/adr/0007-staging-ahead-of-production.md)) | `ansible`, with sudo |

## Playbooks

`playbooks/k3s.yml` configures both hosts the same way: `automation_user` (the `ansible` user, its key, passwordless sudo),
`journald`, `packages` (base packages, no snapd), `unattended_upgrades` and
`ssh_hardening` (`00-hardening.conf`, read before cloud-init's
`50-cloud-init.conf`), then `k3s`: the release binary checked by sha256, its systemd
unit and `/etc/rancher/k3s/config.yaml`, on a host with no swap. `playbooks/site.yml`
runs every playbook.

Without `--limit`, a run changes both hosts, and a changed k3s setting restarts k3s on
each. Name the host, staging first:

```bash
infra/ansible/ansible.sh ansible-playbook playbooks/k3s.yml --diff --check --limit bta-staging-k3s
infra/ansible/ansible.sh ansible-playbook playbooks/k3s.yml --diff --limit bta-staging-k3s
```

The first run on a new k3s host connects as root, since the `ansible` user does not
exist yet; every later run connects as `ansible`:

```bash
infra/ansible/ansible.sh ansible-playbook playbooks/k3s.yml --diff --limit <host> -e ansible_user=root
```

What each setting of a k3s host is, and why it is there: `docs/infrastructure.md`, *The CX33*.

### The k3s API

The API server listens on the host's port 6443, which the Hetzner firewall does not
open. It is reached through SSH, and its admin kubeconfig is `/etc/rancher/k3s/k3s.yaml`
on the host, readable by root only:

```bash
ssh -N -L 16443:127.0.0.1:6443 bta-prod-k3s     # leave it running
ssh bta-prod-k3s sudo k3s kubectl get nodes     # or on the host itself
```

The kubeconfig's `server` is `https://127.0.0.1:6443`, which the certificate covers; a
copy used through the tunnel points at port 16443 instead.

An upgrade changes `k3s_version` and `k3s_sha256` (from the release's
`sha256sum-amd64.txt`) in `roles/k3s/defaults/main.yml`, with the lab's node image in
`../k8s/lab/cluster.yaml` moved to the same release.

## Running it

Ansible runs only on the maintainer's machine, through `ansible.sh`, in the image built
from `Dockerfile`: Python, openssh, age and rclone from a base image pinned by digest,
Ansible and ansible-lint pinned by hash in `requirements.txt`, the two
collections of `requirements.yml` from GitHub, pinned by commit, and sops checked against
its sha256. CI takes the same image, built if it is missing, and runs `ansible-lint` and `--syntax-check` with no
network and no access to a server (`scripts/ci/lint-infra.sh`).

```bash
infra/ansible/ansible.sh ansible-playbook playbooks/ping.yml
infra/ansible/ansible.sh ansible-lint
```

The inventory names hosts and nothing else. Each name is a `Host` entry in
`~/.ssh/config`, which `ansible.sh` mounts read-only:

```
Host bta-prod-k3s
  HostName <IPv4 of the CX33>
  IdentityFile ~/.ssh/hetzner_vps
  IdentitiesOnly yes
```

for each host. The addresses are the servers' primary IPv4s (Hetzner
console, or `../terraform/tf.sh hetzner state show` on a primary IP). Host keys are
checked against `~/.ssh/known_hosts`, which the container cannot write: a first
connection to a host is made with plain `ssh` beforehand.

## Secrets

Secrets are in `*.sops.yml` files, encrypted with SOPS to the maintainer's age key
(`.sops.yaml`); the private key is on the maintainer's machine only
(`~/.config/sops/age/keys.txt`), which `ansible.sh` mounts read-only. CI has no key:
`ansible-lint` and `--syntax-check` never decrypt. The `community.sops` vars plugin
decrypts any `inventory/group_vars/<group>/*.sops.yml` when a playbook loads the
inventory; no group has one today.

`r2-backups-write.sops.yml` holds an R2 token with Object Read & Write on `bta-db-backups`
only (`r2_access_key_id`, `r2_secret_access_key`) and the bucket's jurisdiction endpoint
(`r2_endpoint`, `https://<account id>.eu.r2.cloudflarestorage.com`).
`../k8s/sealed-secrets-key.sh` uploads the Sealed Secrets key backups with it. Edit it in
place, which opens `$EDITOR` on the clear text and re-encrypts on save:

```bash
infra/ansible/ansible.sh sops edit r2-backups-write.sops.yml
```

## Database backups

Production's backups are made in its cluster: `docs/infrastructure.md`, *Database and
backups*, and `infra/k8s/README.md` of the branch `v0`, which production follows.

### Restore test

A backup that has never been restored is not a backup. `restore-test.sh` restores the
latest nightly dump into a throwaway PostgreSQL, at the version
`docker/docker-compose.yml` names, on the maintainer's machine, and prints its row counts
next to production's, read through `../k8s/k.sh` (the tunnel must be up:
`../k8s/tunnel.sh up`). Run it after any change to the backup job
(`db-backup.yaml`, on the branch `v0`), and monthly:

```bash
infra/ansible/restore-test.sh          # latest under daily/
infra/ansible/restore-test.sh weekly   # latest under weekly/
```

It reads `~/.config/bta-ansible/r2-backups-read.env` (mode 600), from an R2 token with
Object Read only on `bta-db-backups`:

```
RCLONE_CONFIG_R2_TYPE=s3
RCLONE_CONFIG_R2_PROVIDER=Cloudflare
RCLONE_CONFIG_R2_ENDPOINT=https://<account id>.eu.r2.cloudflarestorage.com
RCLONE_CONFIG_R2_ACCESS_KEY_ID=...
RCLONE_CONFIG_R2_SECRET_ACCESS_KEY=...
RCLONE_CONFIG_R2_NO_CHECK_BUCKET=true
```

The backup goes from R2 through `age -d` into `pg_restore` as a stream: the decrypted
dump is never written to disk. Production keeps running after the dump, so its counts
are equal or higher, never lower.

## Updating Ansible or ansible-lint

Edit `requirements.in`, then regenerate the hashes in the base image (collections:
the commit of the new release's tag, and its version beside it, in `requirements.yml`; sops: `SOPS_VERSION` and `SOPS_SHA256` in `Dockerfile`, from the
release's `checksums.txt`):

```bash
docker run --rm -u "$(id -u):$(id -g)" -e HOME=/tmp -v "$PWD/infra/ansible:/w" -w /w \
  "$(sed -n 's/^FROM //p' infra/ansible/Dockerfile)" sh -c \
  'pip install -q --user pip-tools && ~/.local/bin/pip-compile -q --generate-hashes \
   --strip-extras --no-header --allow-unsafe -o requirements.txt requirements.in'
```
