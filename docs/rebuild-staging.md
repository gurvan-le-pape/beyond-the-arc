# Rebuilding staging

Reinstalls `bta-staging-k3s` (the CX23) from an empty disk to a running
`staging.beyondthearc.app`. What staging is, and why it exists:
[ADR 0007](./adr/0007-staging-ahead-of-production.md).

Nothing on the server needs saving first: the migrations and the scheduler make all of the
database again. The server itself, its IPv4, its DNS record and its login stay as they are
in Terraform, so no Terraform run is needed.

Step 5 has been checked with a server-side dry run only, never on a new cluster. The others
have been run in this order.

## What you need

| What | Where |
|---|---|
| The Hetzner console, to reinstall the server | the maintainer's account |
| The SSH key and the `Host bta-staging-k3s` entry | `~/.ssh` (`infra/ansible/README.md`, *Running it*) |
| The age private key, which opens the Sealed Secrets backup | `~/.config/sops/age/keys.txt` |
| The backup of staging's Sealed Secrets key | `~/.config/bta-k8s/sealed-secrets-key-staging-<time>.yaml.age`, and in R2 under `sealed-secrets/staging/` in `bta-db-backups` |

Every command runs from the repo root, on an up-to-date `main`.

## Steps

**1. Reinstall the server.** In the Hetzner console, on `bta-staging-k3s` and not
`bta-prod-k3s`: disable protection, *Rebuild* with Ubuntu 24.04, enable protection again
(Terraform expects it on), and power the server on if it is off.

**2. Accept its new host key.** The address is the same, the key is not:

```bash
ssh-keygen -R "$(ssh -G bta-staging-k3s | awk '/^hostname /{print $2}')"
ssh root@bta-staging-k3s hostname     # bta-staging-k3s
```

If it refuses the key, the rebuild did not install it: add it to root's
`authorized_keys` through Hetzner's Rescue mode.

**3. Install k3s.** The first run connects as root, then turns root login off. Always with
`--limit`: without it, the playbook changes production too.

```bash
infra/ansible/ansible.sh ansible-playbook playbooks/k3s.yml --check --limit bta-staging-k3s -e ansible_user=root
infra/ansible/ansible.sh ansible-playbook playbooks/k3s.yml --limit bta-staging-k3s -e ansible_user=root
infra/ansible/ansible.sh ansible-playbook playbooks/k3s.yml --check --limit bta-staging-k3s     # changed=0
```

**4. Reach the new cluster.** Its certificates are new, so the old kubeconfig is refused:

```bash
export BTA_CLUSTER=staging
infra/k8s/tunnel.sh down
infra/k8s/tunnel.sh kubeconfig
infra/k8s/tunnel.sh up
infra/k8s/k.sh kubectl get nodes      # Ready
```

**5. Restore the Sealed Secrets key, before Argo CD.** The controller makes a key of its own
when it starts and finds none, and then cannot open what `infra/k8s/issuers/staging/` holds:

```bash
infra/ansible/ansible.sh sh -c 'age -d -i "$SOPS_AGE_KEY_FILE"' \
  < ~/.config/bta-k8s/sealed-secrets-key-staging-<time>.yaml.age |
  infra/k8s/k.sh kubectl apply -f -
```

Without a backup, go on, then seal the Cloudflare token again after step 6
(`infra/k8s/README.md`, *Certificates*), merge the file, and back up the new key with
`infra/k8s/sealed-secrets-key.sh`.

**6. Install Argo CD**, which installs everything else from `main`:

```bash
infra/k8s/k.sh ./bootstrap.sh
infra/k8s/k.sh kubectl -n argocd get applications
```

On the way, the migration fails until the database is up, then is retried.

## Checking it

- Every Application is `Synced` and `Healthy`. `issuers` stays `Degraded` when the
  Cloudflare token cannot be decrypted.
- The certificate is ready: `infra/k8s/k.sh kubectl -n bta get certificate`.
- The scheduler set up two leagues only:
  `infra/k8s/k.sh kubectl -n bta logs deploy/scheduler | grep "Season limited"`. It then
  plays the season's past matches, which is when the server uses the most memory.
- `https://staging.beyondthearc.app/en` redirects to the Cloudflare login, and shows the
  site after it.
- Memory, on the server: `AnonPages` in `/proc/meminfo` stays under 75 % of `MemTotal`.

Close the tunnel when done: `infra/k8s/tunnel.sh down`.
