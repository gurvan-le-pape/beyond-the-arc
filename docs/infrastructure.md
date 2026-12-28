# Infrastructure

> Where Beyond The Arc runs and how a request reaches it: the hosts, the network path, the cluster, the database's backups, and the local stack. Why it is built this way is in the [architecture decision records](./adr/README.md); how to operate each part is in the READMEs of `infra/k8s`, `infra/ansible` and `infra/terraform`.

---

## Overview

Production runs on **single-node k3s on a Hetzner CX33** (4 vCPU, 8 GB, 80 GB local disk, Ubuntu 24.04), since 2026-11-30 ([ADR 0001](./adr/0001-k3s-single-node.md)). Everything in the cluster is deployed by Argo CD from this repository; production's from the branch `v0`, staging's from `main`, and the images through Argo CD Image Updater ([ADR 0002](./adr/0002-gitops-deploys.md)).

```
visitor ─▶ Cloudflare (proxy, TLS, crawler rules, Access for Grafana)
            │  80/443, from Cloudflare's ranges only
            ▼
          CX33 ─ k3s
            Traefik ─┬─ /api ─▶ backend ─┐
                     ├─ /    ─▶ frontend ─┤ (server-side calls to backend)
                     └─ grafana. ─▶ Grafana
                                          ▼
                               PostgreSQL (CloudNativePG) ◀─ scheduler
                                          │ WAL + weekly base backups
                                          ▼
                                    Cloudflare R2
```

| Host | What it is |
|---|---|
| `bta-prod-k3s` (CX33) | production: k3s, Argo CD, the application, PostgreSQL, observability |
| `bta-staging-k3s` (CX23) | staging: V1 and its database, backed up, under its own Argo CD, without observability ([ADR 0007](./adr/0007-staging-ahead-of-production.md), [rebuilding it](./rebuild-staging.md)) |
| the lab | k3s in Docker (k3d) on the maintainer's machine, the same k3s release capped at 8 GB, where cluster changes are tried first |

What defines each part:

| Layer | Where | Applied by |
|---|---|---|
| Servers, firewalls, primary IPs | `infra/terraform/hetzner` | Terraform, with a write token created for the apply ([ADR 0004](./adr/0004-terraform-state-and-tokens.md)) |
| DNS records, Cloudflare Access, the R2 bucket's rules | `infra/terraform/cloudflare` | the same |
| The repository's settings, environments and variables | `infra/terraform/github` | the same |
| Each host's OS: users, SSH, packages, k3s itself | `infra/ansible` | `ansible-playbook` from the maintainer's machine |
| Everything inside the cluster | `infra/k8s` | Argo CD, from `v0` on production, from `main` on staging and the lab |
| The images | `docker/`, `.github/workflows/ci.yml` | CI, on every commit of `main` or `v0` |

---

## Network path

**Cloudflare.** `beyondthearc.app`, `www.beyondthearc.app` and `grafana.beyondthearc.app` are proxied records (orange cloud) pointing at the CX33. The zone's SSL/TLS mode is **Full (strict)**: Cloudflare terminates the visitor's TLS, then opens a second TLS connection to the origin and verifies its certificate, so an expired or wrongly named origin certificate takes the site down. The crawler rules and the managed challenge on `/en/players/…` and `/en/matches/…` live in the zone.

**The firewall.** `firewall-k3s` (`infra/terraform/hetzner/main.tf`) opens TCP 22 to everyone, and 80 and 443 to Cloudflare's published ranges only, so a request sent straight to the server's address times out instead of skipping Cloudflare's rules and the Access gate. The Kubernetes API (6443) is not open: it is reached through an SSH tunnel (`infra/k8s/tunnel.sh`). The ranges are a list in that file, as they stood on 2026-11-18: if Cloudflare adds one, traffic through it is refused until the list is updated.

**Traefik**, k3s's bundled ingress controller, is the only entry point in the cluster. It redirects HTTP to HTTPS, routes `/api` (the API and its Swagger UI) to the backend, `api` for V1, and everything else to the frontend, `web` for V1, and writes a JSON access log with each request's `OriginDuration`, the time spent on the pod (`infra/k8s/traefik/helmchartconfig.yaml`). It records no client address: behind k3s's ServiceLB every request appears to come from inside the cluster, and recovering the real one was decided against ([ADR 0006](./adr/0006-no-client-ips.md)).

**Security headers** are a Traefik Middleware on the application's routes (`infra/k8s/app/base/security-headers.yaml`), on every response including errors: `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Strict-Transport-Security`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-XSS-Protection: 0` and a `Content-Security-Policy`:

```
default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline';
img-src 'self' data: blob: https://tile.openstreetmap.org; connect-src 'self' https://tile.openstreetmap.org;
worker-src 'self' blob:; font-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'
```

The external origins are the OpenStreetMap tile server the clubs map draws from (`basemap.ts`): `tile.openstreetmap.org`, the one hostname OSM's tile policy accepts. MapLibre fetches tiles, paints them through `blob:` URLs and runs a `blob:` worker. Sentry needs no entry, since it reports through the same-origin `/monitoring` tunnel. `'unsafe-inline'` in `script-src` is for the inline scripts Next.js emits without a nonce. A change that loads anything from another origin (a tile server, a font, an analytics script) needs this header updated in the same pull request, or the browser blocks it.

V1 answers with the same six headers (`infra/k8s/v1/base/security-headers.yaml`), but for two addresses of the policy. The map tiles are gone, since its map draws from its own files. Sentry's address is in `connect-src`, since the browser sends its reports there directly: a relay on the site would forward the visitor's address. `e2e/v1/headers.spec.ts` checks the six on a page, a missing page and the API, and that a report leaves the browser and a tile does not.

**Certificates.** cert-manager issues them from Let's Encrypt by DNS-01: it writes an `_acme-challenge` TXT record through Cloudflare's API, so issuance needs no inbound port and works behind the proxy. One certificate covers the apex and `www`, another Grafana; cert-manager renews both. The Cloudflare token it uses can edit DNS records on this zone only, is sealed per cluster, and **expires on 2027-02-25**: replace and reseal it before then, or renewals stop (`infra/k8s/README.md`, *Certificates*).

**Grafana sits behind Cloudflare Access.** A Zero Trust application (`Grafana`, team `tiny-tree-2362`, Free plan, in `infra/terraform/cloudflare`) covers `grafana.beyondthearc.app`: a visitor proves an allowed e-mail address with a one-time PIN, then still logs in to Grafana.

**So does staging.** `staging.beyondthearc.app` is a proxied record pointing at the CX23, behind an Access application of its own (`Staging`) with the same allowed addresses. Its certificate is issued by DNS-01, so no path is left open.

---

## The CX33

Configured by `infra/ansible/playbooks/k3s.yml`: the `ansible` user with passwordless sudo, journald capped, base packages, unattended security upgrades, SSH hardening, and k3s from its release binary, checked against a pinned sha256. The host has **no swap**: the k3s role refuses a host with swap on, since the memory measurements and the no-go threshold of ADR 0001 assume none. It has **no separate volume**: PostgreSQL's data is on the local disk, through k3s's local-path storage, and its durability comes from the backups in R2, not from the disk.

### SSH

Port 22 is the one open port that answers with a service the internet can talk to, and it is under continuous automated attack. **Keys only**, and on the CX33 **no root login**: the `ssh_hardening` role writes `/etc/ssh/sshd_config.d/00-hardening.conf` with `PasswordAuthentication no`, `KbdInteractiveAuthentication no` and `PermitRootLogin no`, and the maintainer connects as `ansible`, with sudo. The run then asserts on `sshd -T` that the effective settings are those.

Two mechanics make this easy to get wrong. `sshd_config` is **first-value-wins**, the opposite of most config systems, and `Include /etc/ssh/sshd_config.d/*.conf` sits at the top of the main file, so drop-ins beat it, and among drop-ins the lexically *first* one wins: the role's file is `00-` so that it is read before cloud-init's `50-cloud-init.conf`. And `sshd_config` is not the effective config: read it with `sshd -T`. Validate with `sshd -t` and apply with `systemctl reload ssh`, never `restart`, so a rejected config leaves the running daemon serving the old one.

The way back in when SSH is unusable is the Hetzner console. It types as a **US QWERTY** keyboard whatever the local layout is: a password with symbols, or letters that move between layouts (`a`/`q`, `z`/`w`, `m`), fails there while being correct.

---

## The cluster

| Namespace | What runs there |
|---|---|
| `bta` | the application: `backend`, `frontend`, `scheduler` Deployments, the `migrate` Job, and the `database` PostgreSQL Cluster |
| `v1` | on staging only: the next version's `web`, `api` and `engine` Deployments, and its `database` PostgreSQL Cluster |
| `argocd` | Argo CD and Image Updater |
| `cnpg-system` | the CloudNativePG operator and the Barman Cloud Plugin |
| `cert-manager` | cert-manager and the Cloudflare token |
| `monitoring` | Prometheus and its operator (kube-prometheus-stack), kube-state-metrics, node-exporter, Grafana, Loki, Alloy, the blackbox exporter |
| `kube-system` | k3s's own (Traefik, CoreDNS, ServiceLB, local-path, metrics-server) and the Sealed Secrets controller |

The full inventory, with every chart's pinned version, is `infra/k8s/README.md`.

**The application.** The `migrate` Job runs `prisma migrate deploy` as an Argo CD PreSync hook: it completes before anything else in a sync is applied, and a failed migration stops the sync with the running pods untouched. The backend and frontend roll one pod at a time, the new one ready before the old one stops, and a stopping pod keeps serving for five seconds while it leaves the Service. The scheduler is one replica with the `Recreate` strategy, so two never run at once. Every pod runs as its image's non-root user, with a read-only root filesystem, no capability and no service account token. `DATABASE_URL` comes from the Secret CloudNativePG writes for the `bta` role, so the password is never in Git.

**Inside the cluster**, the frontend reaches the backend at `http://backend:4000/api` (`INTERNAL_API_URL`) for server-side rendering; the browser calls `/api` on the host that served the page (`NEXT_PUBLIC_API_URL`), which Traefik routes to the backend.

**Secrets** are committed sealed to each cluster's Sealed Secrets key ([ADR 0005](./adr/0005-secrets-sops-and-sealed-secrets.md)). The controller's key never renews on its own, and its backup, age-encrypted, is on the maintainer's machine and on R2 (`infra/k8s/sealed-secrets-key.sh`).

**Observability** is described in [`observability.md`](./observability.md). In short: Prometheus keeps 15 days, Loki 31 days, Alloy ships every pod's logs, and Grafana evaluates the alert rules of `docker/config/grafana/provisioning/alerting/rules.yml` and e-mails them through Gmail.

---

## Database and backups

PostgreSQL 18.7 runs as one instance under the CloudNativePG operator ([ADR 0003](./adr/0003-cloudnativepg-backups-r2.md)). Production's `shared_buffers` is 1 GB instead of PostgreSQL's 128 MB, and every cluster loads `pg_stat_statements`: `SELECT query, calls, mean_exec_time FROM pg_stat_statements ORDER BY total_exec_time DESC` lists the queries that cost the most. Changing either restarts the instance, which CloudNativePG does on its own when Argo CD applies the change: the site cannot read data for about a minute. Its WAL is archived continuously to the R2 bucket `bta-db-backups` (EU jurisdiction) under `cnpg/production/`, compressed with zstd, and a base backup is taken every Monday at 03:00 UTC, uncompressed because R2 refuses barman-cloud's compressed multipart uploads. Any point in the last 14 days can be restored. Two Grafana rules watch it: *Database Backup Missing* (no base backup for 170 hours) and *WAL Archiving Failing*.

`infra/k8s/restore-test-cnpg.sh` proves the backups restore: it sets a named restore point on production, restores a second Cluster from R2 to that point, and compares row counts. On 2026-11-28 it restored 9.2 GB and its WAL in 216 s, identical. `infra/k8s/restore.sh` loads a logical dump into a cluster's database instead, which is how the lab gets production's data.

These backups are encrypted at rest by R2, not with the maintainer's age key, and are not under a bucket lock (ADR 0003 says why). The second copy is both: the `db-backup` CronJob (`infra/k8s/database/production/db-backup.yaml`) dumps the database nightly at 04:30 Paris time with `pg_dump`, encrypts the dump to the maintainer's age key, which no server holds, and uploads it under `daily/`, locked for 7 days, Monday's also under `weekly/`, locked for 28. It restores with `age -d` and `pg_restore` anywhere, without CloudNativePG (`infra/k8s/restore.sh` streams one into a cluster). The *Database Backup Missing* alert fires when no run has succeeded for 26 hours. The dump of 2026-12-22 was restored on the maintainer's machine: 2.2 GB downloaded and decrypted in 98 s, then 14 GB restored in 234 s with four parallel jobs, holding 518,856 matches and 114.8 million events, the figures the regeneration of 2026-12-20 ended on. Every completed match that was not forfeited has its events, its box score and period scores that add up.

V1's database on staging is archived and backed up the same way, to a bucket of its own, `bta-staging-db-backups`, whose key opens nothing of production's (`infra/k8s/README.md`, *V1's database on staging*).

---

## Deploys

CI builds the images of `scripts/ci/images.sh` once per commit of `main` or `v0`, scans them with Trivy (`scripts/ci/trivy-scan.sh`), starts them against a migrated PostgreSQL (`scripts/ci/boot-check.sh`), and pushes them to GHCR tagged with the commit's SHA, after `v0-` on `v0`. Image Updater picks the newest within two minutes and Argo CD syncs: the migration, then the rolling update. Staging takes `main`'s; production takes `v0`'s once they are promoted by hand ([`operations.md`](./operations.md)). CI holds no credential to the cluster. Rolling back production is a revert merged on `v0`, promoted the same way. Details in [`ci-cd.md`](./ci-cd.md).

---

## Local development

`make up` builds the images of `web`, `api` and `engine` from the checkout, starts them with a PostgreSQL 18 of their own (`docker/docker-compose.yml`) and returns once the site answers on `http://localhost:3000`. They are the images CI builds, not dev servers: an edit shows after another `make up`, or at once with `npm run dev` inside the app's folder.

A Traefik in front sends `/api` to the API and the rest to the site, with the security headers of the clusters' own file (`infra/k8s/v1/base/security-headers.yaml`), so `make e2e` runs the same journeys here as on staging. Its routes come from `docker/proxy/routes.sh`, which CI's boot check uses too.

- **No environment file.** The database takes no password: its port is published on loopback only, as the site's is, and it holds nothing private.
- **The names.** Compose names the project `beyond-the-arc`, and so the database's volume `beyond-the-arc_database`. `make down` keeps it, and no target deletes it.
- **`init: true` on every service.** PostgreSQL ends every connection when a process it did not start exits under it, which a health check that runs out of time could do if PostgreSQL were the container's first process.
- **6 processors for the whole stack,** shared out with `cpus`, since the CI's runners are on the same machine. The builds are outside that limit. `contracts` checks both.

The stack has no Prometheus, Grafana or Loki: those run on production only. The previous version's local stack is on the branch `v0`.

---

## Images

### frontend and backend — multi-stage builds

Both Dockerfiles share a `base` stage and produce a minimal runtime image:

```
base  →  dev    (bind-mounted source, dev server)
      →  build  (copied source, compiled output)
      →  prod   (runtime artifacts only, non-root)
```

The `base` stage installs dependencies (`npm ci`) so they are cached separately from the source. In the `dev` target the source is not copied into the image: it is bind-mounted at runtime. The `build` stage copies the source and runs `npm run build`. The `prod` stage starts from a fresh `node:24-alpine`, contains no build toolchain or source, and runs as the unprivileged `node` user:

- **backend**: `dist/` from the build stage and production dependencies only. `tsc-alias` rewrites the TypeScript path aliases at build time, so the app runs under plain `node dist/main`. Prisma 7's CLI toolchain (a production dependency of `@prisma/client`, unused at runtime) is stripped, along with the WASM query compilers of databases other than PostgreSQL. The image carries its commit as `SENTRY_RELEASE`.
- **frontend**: Next.js `output: "standalone"`: `server.js`, the traced subset of `node_modules`, `.next/static` and `public/`, run with `node server.js`. `NEXT_PUBLIC_API_URL` is inlined at build time; it is the relative `/api`, so one image serves any host. `SENTRY_AUTH_TOKEN`, for the source-map upload, is a BuildKit secret mount, never a build argument, which would persist in the image's metadata.

### migrate — Prisma Migrate

The backend Dockerfile's `migrate` target: the dependency stage with `prisma migrate deploy` as its command. Migrations live in `apps/backend/prisma/migrations/`: `0_init` (the baseline, including the SQL Prisma's schema language cannot express: CHECK constraints, partial indexes, and the leaderboard triggers that `20261107160000_drop_leaderboards` later dropped), `1_seed_static_data` (the reference data), then one directory per schema change. `migrate deploy` applies whatever `_prisma_migrations` says is missing, so a change reaches an existing database as well as a new one.

### scheduler — non-root Python

The scheduler's Dockerfile creates a dedicated `appuser` and sets `PYTHONPATH` so the pipeline's imports resolve from its root. On startup it resumes the live matches, then ticks every 5 seconds; see [`data-pipeline.md`](./data-pipeline.md).

---

## Known limitations

**Cluster changes are tried on the lab, not on a copy of production.** The lab runs the same k3s release and the same manifests, but not the same data volume or traffic. Staging is a real server, but it runs V1, not what production runs, and has no observability (see [`architecture.md`](./architecture.md#known-limitations)).

**Host configuration is applied by hand.** The Ansible playbooks reproduce each host and `--check --diff` reports drift, but nothing runs them on a schedule or in CI, which holds no server access.

**Cloudflare's ranges are kept by hand** in `infra/terraform/hetzner/main.tf`, and nothing checks them against https://www.cloudflare.com/ips/. A range Cloudflare adds would see its traffic refused by the firewall: a partial outage with no error on our side.
