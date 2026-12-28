# Rebuilding staging

Reinstalls `bta-staging-k3s` (the CX23) from an empty disk to a running
`staging.beyondthearc.app`. What staging is, and why it exists:
[ADR 0007](./adr/0007-staging-ahead-of-production.md).

Nothing on the server needs saving first: the migrations and the scheduler make all of the
database again. V1's own database is empty, and a rebuild erases it with its backups (step 6). The server itself, its IPv4, its DNS record and its login
stay as they are in Terraform, so no Terraform run is needed.

The steps have been run in this order, except steps 5 and 6. Step 5 has restored a key on a
new lab cluster, with the lab's backup
([Measured](#measured-steps-5-and-7-on-a-new-lab-cluster)), and staging's own backup has only
been through a server-side dry run. Step 6 has never been run on staging.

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
when it starts and finds none, and then cannot open what `infra/k8s/issuers/staging/` and `infra/k8s/v1/staging/` hold:

```bash
infra/ansible/ansible.sh sh -c 'age -d -i "$SOPS_AGE_KEY_FILE"' \
  < ~/.config/bta-k8s/sealed-secrets-key-staging-<time>.yaml.age |
  infra/k8s/k.sh kubectl apply -f -
```

Without a backup, go on, then seal the Cloudflare token and V1's R2 key
(the command is in `infra/k8s/v1/staging/r2-cnpg.sealed.yaml`) again after step 7
(`infra/k8s/README.md`, *Certificates*), merge the files, and back up the new key with
`infra/k8s/sealed-secrets-key.sh`.

**6. Empty the old backups of V1's database.** Its new cluster refuses to archive into a folder
another one has written. In the Cloudflare dashboard, R2, bucket `bta-staging-db-backups` and
not `bta-db-backups`, delete the folder `v1/`. This erases V1's data on staging for good: the
server's copy went in step 1. These steps do not bring it back.

**7. Install Argo CD**, which installs everything else from `main`:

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

## Measured: steps 5 and 7 on a new lab cluster

On 2026-12-22, on the maintainer's machine, an empty k3d cluster shaped like the lab
(`infra/k8s/lab/cluster.yaml`: one node, 8 GB) served the site after **5 min 57 s**. That
is the time from no cluster to the platform deployed from Git. **It is not a disaster recovery
time:** it covers neither the server nor the data.

| From an empty Docker | Elapsed |
|---|---|
| Cluster created, node `Ready` | 18 s |
| Sealed Secrets key restored from its `age` backup | 19 s |
| Argo CD installed, `root` applied | 59 s |
| Database healthy | 2 min 59 s |
| Every platform Application healthy | 3 min 37 s |
| `app` healthy; `/en` and `/api/health` answer 200 | 5 min 57 s |

All 12 Applications ended `Synced` and `Healthy`. The migration failed twice while the
database was starting, then passed on its third try.

**The sealed secrets came back.** With the key restored before Argo CD, the controller
decrypted the three `SealedSecret`s this run used: the database passwords of the API and of
the engine, and Grafana's login. The key was the lab's, from its backup of 2026-11-27.

**Included:** creating the cluster, restoring the key, Argo CD, the platform's charts, a new
database with every migration, and the application's published images.

**Excluded,** each of which a real recovery needs or may need:

- the server: ordering or reinstalling it, its host key, and k3s through Ansible (steps 1 to 4);
- Terraform, DNS and the tunnel;
- the TLS certificates: `components.issuers` was off, so neither cert-manager's issuers nor the
  sealed Cloudflare token were exercised;
- the CI runners: `components.arc` was off;
- the data: no restore from R2. The database started empty, and the engine generated the
  lab's one league and played its 1,488 past matches, which was not timed. Restoring production's
  backup is another procedure (`infra/k8s/restore-test-cnpg.sh`);
- the time to notice the loss, find the credentials and decide to rebuild.

It is one run, on an 8-core machine that was running a CI job at the same time; staging's
CX23 has two cores. Read it as an order of magnitude.
