# Infrastructure

> Where Beyond The Arc runs and how a request reaches it: the hosts, the network path, the cluster, the database's backups, and the Compose stack used for local development. Why it is built this way is in the [architecture decision records](./adr/README.md); how to operate each part is in the READMEs of `infra/k8s`, `infra/ansible` and `infra/terraform`.

---

## Overview

Production runs on **single-node k3s on a Hetzner CX33** (4 vCPU, 8 GB, 80 GB local disk, Ubuntu 24.04), since 2026-11-30 ([ADR 0001](./adr/0001-k3s-single-node.md)). Everything in the cluster is deployed by Argo CD from this repository; the application follows `main` through Argo CD Image Updater ([ADR 0002](./adr/0002-gitops-deploys.md)).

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
| `bta-prod-compose` (CX23) | the previous production, on Docker Compose, kept idle as a rollback until about 2026-12-14, then rebuilt as staging (see *Rollback host*) |
| the lab | k3s in Docker (k3d) on the maintainer's machine, the same k3s release capped at 8 GB, where cluster changes are tried first |

What defines each part:

| Layer | Where | Applied by |
|---|---|---|
| Servers, firewalls, primary IPs | `infra/terraform/hetzner` | Terraform, with a write token created for the apply ([ADR 0004](./adr/0004-terraform-state-and-tokens.md)) |
| DNS records, Cloudflare Access, the R2 bucket's rules | `infra/terraform/cloudflare` | the same |
| The repository's settings, environments and variables | `infra/terraform/github` | the same |
| Each host's OS: users, SSH, packages, k3s itself | `infra/ansible` | `ansible-playbook` from the maintainer's machine |
| Everything inside the cluster | `infra/k8s` | Argo CD, from `main` |
| The images | `docker/`, `.github/workflows/ci.yml` | CI, on every `main` commit |

---

## Network path

**Cloudflare.** `beyondthearc.app`, `www.beyondthearc.app` and `grafana.beyondthearc.app` are proxied records (orange cloud) pointing at the CX33. `rehearsal.beyondthearc.app`, the name the CX33 was tested under before the cutover, points there too, with its certificate and Ingress rule; all three go with the CX23's rebuild. The zone's SSL/TLS mode is **Full (strict)**: Cloudflare terminates the visitor's TLS, then opens a second TLS connection to the origin and verifies its certificate, so an expired or wrongly named origin certificate takes the site down. The crawler rules and the managed challenge on `/en/players/…` and `/en/matches/…` live in the zone.

**The firewall.** `firewall-k3s` (`infra/terraform/hetzner/main.tf`) opens TCP 22 to everyone, and 80 and 443 to Cloudflare's published ranges only, so a request sent straight to the server's address times out instead of skipping Cloudflare's rules and the Access gate. The Kubernetes API (6443) is not open: it is reached through an SSH tunnel (`infra/k8s/tunnel.sh`). The ranges are a list in that file, as they stood on 2026-11-18: if Cloudflare adds one, traffic through it is refused until the list is updated.

**Traefik**, k3s's bundled ingress controller, is the only entry point in the cluster. It redirects HTTP to HTTPS, routes `/api` (the API and its Swagger UI) to the backend and everything else to the frontend, and writes a JSON access log with each request's `OriginDuration`, the time spent on the pod (`infra/k8s/traefik/helmchartconfig.yaml`). It records no client address: behind k3s's ServiceLB every request appears to come from inside the cluster, and recovering the real one was decided against ([ADR 0006](./adr/0006-no-client-ips.md)).

**Security headers** are a Traefik Middleware on the application's routes (`infra/k8s/app/base/security-headers.yaml`), on every response including errors: `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Strict-Transport-Security`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-XSS-Protection: 0` and a `Content-Security-Policy`:

```
default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline';
img-src 'self' data: blob: https://a.tile.openstreetmap.org; connect-src 'self' https://a.tile.openstreetmap.org;
worker-src 'self' blob:; font-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'
```

The external origins are the OpenStreetMap tile server the clubs map draws from (`ClubsMap.tsx`): MapLibre fetches tiles, paints them through `blob:` URLs and runs a `blob:` worker. Sentry needs no entry, since it reports through the same-origin `/monitoring` tunnel. `'unsafe-inline'` in `script-src` is for the inline scripts Next.js emits without a nonce. A change that loads anything from another origin (a tile server, a font, an analytics script) needs this header updated in the same pull request, or the browser blocks it.

**Certificates.** cert-manager issues them from Let's Encrypt by DNS-01: it writes an `_acme-challenge` TXT record through Cloudflare's API, so issuance needs no inbound port and works behind the proxy. One certificate covers the apex and `www`, another Grafana; cert-manager renews both. The Cloudflare token it uses can edit DNS records on this zone only, is sealed per cluster, and **expires on 2027-02-25**: replace and reseal it before then, or renewals stop (`infra/k8s/README.md`, *Certificates*).

**Grafana sits behind Cloudflare Access.** A Zero Trust application (`Grafana`, team `tiny-tree-2362`, Free plan, in `infra/terraform/cloudflare`) covers `grafana.beyondthearc.app`: a visitor proves an allowed e-mail address with a one-time PIN, then still logs in to Grafana. A second application, `Grafana ACME`, bypasses Access on `/.well-known/acme-challenge/` for the CX23's Certbot, which answers HTTP-01 challenges; cert-manager does not need it, and it goes when the CX23 is rebuilt.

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
| `argocd` | Argo CD and Image Updater |
| `cnpg-system` | the CloudNativePG operator and the Barman Cloud Plugin |
| `cert-manager` | cert-manager and the Cloudflare token |
| `monitoring` | Prometheus and its operator (kube-prometheus-stack), kube-state-metrics, node-exporter, Grafana, Loki, Alloy, the blackbox exporter |
| `kube-system` | k3s's own (Traefik, CoreDNS, ServiceLB, local-path, metrics-server) and the Sealed Secrets controller |

The full inventory, with every chart's pinned version, is `infra/k8s/README.md`.

**The application.** The `migrate` Job runs `prisma migrate deploy` as an Argo CD PreSync hook: it completes before anything else in a sync is applied, and a failed migration stops the sync with the running pods untouched. The backend and frontend roll one pod at a time, the new one ready before the old one stops, and a stopping pod keeps serving for five seconds while it leaves the Service. The scheduler is one replica with the `Recreate` strategy, so two never run at once. Every pod runs as its image's non-root user, with a read-only root filesystem, no capability and no service account token. `DATABASE_URL` comes from the Secret CloudNativePG writes for the `bta` role, so the password is never in Git.

**Inside the cluster**, the frontend reaches the backend at `http://backend:4000/api` (`INTERNAL_API_URL`) for server-side rendering; the browser calls `/api` on the host that served the page (`NEXT_PUBLIC_API_URL`), which Traefik routes to the backend.

**Secrets** are committed sealed to each cluster's Sealed Secrets key ([ADR 0005](./adr/0005-secrets-sops-and-sealed-secrets.md)). The controller's key never renews on its own, and its backup, age-encrypted, is on the maintainer's machine and on R2 (`infra/k8s/sealed-secrets-key.sh`).

**Observability** is described in [`observability.md`](./observability.md). In short: Prometheus keeps 15 days, Loki 31 days, Alloy ships every pod's logs, and Grafana evaluates the nine alert rules of `docker/config/grafana/provisioning/alerting/rules.yml` (the files under `docker/config/` are shared with the Compose stack) and e-mails them through Gmail.

---

## Database and backups

PostgreSQL 18.7 runs as one instance under the CloudNativePG operator ([ADR 0003](./adr/0003-cloudnativepg-backups-r2.md)). Its WAL is archived continuously to the R2 bucket `bta-db-backups` (EU jurisdiction) under `cnpg/production/`, compressed with zstd, and a base backup is taken every Monday at 03:00 UTC, uncompressed because R2 refuses barman-cloud's compressed multipart uploads. Any point in the last 14 days can be restored. Two Grafana rules watch it: *Database Backup Missing* (no base backup for 170 hours) and *WAL Archiving Failing*.

`infra/k8s/restore-test-cnpg.sh` proves the backups restore: it sets a named restore point on production, restores a second Cluster from R2 to that point, and compares row counts. On 2026-11-28 it restored 9.2 GB and its WAL in 216 s, identical. `infra/k8s/restore.sh` loads a logical dump into a cluster's database instead, which is how the lab gets production's data.

These backups are encrypted at rest by R2, not with the maintainer's age key, and are not under a bucket lock (ADR 0003 says why). The second copy is both: the `db-backup` CronJob (`infra/k8s/database/production/db-backup.yaml`) dumps the database nightly at 04:30 Paris time with `pg_dump`, encrypts the dump to the maintainer's age key, which no server holds, and uploads it under `daily/`, locked for 7 days, Monday's also under `weekly/`, locked for 28. It restores with `age -d` and `pg_restore` anywhere, without CloudNativePG (`infra/k8s/restore.sh` streams one into a cluster). The *Database Backup Missing* alert fires when no run has succeeded for 26 hours.

---

## Deploys

CI builds the four images once per `main` commit, scans them with Trivy (`scripts/ci/trivy-scan.sh`), starts them against a migrated PostgreSQL (`scripts/ci/boot-check.sh`), and pushes them to GHCR tagged with the commit's SHA. Image Updater picks the newest within two minutes and Argo CD syncs: the migration, then the rolling update. CI holds no credential to the cluster. Rolling back the application is a revert merged on `main`. Details in [`ci-cd.md`](./ci-cd.md).

The CI job that deployed to the CX23 over SSH still exists and is switched off by the repository variable `DEPLOY_ENABLED=false`.

---

## Rollback host

Until it is rebuilt as staging (about 2026-12-14), the CX23 keeps the Compose stack as it stood at the cutover: PostgreSQL, the backend and the frontend running with the data of 2026-11-30 17:31 Paris time; the scheduler and Grafana stopped; the nightly backup timer disabled. No DNS record points at it. Its configuration is `infra/ansible/playbooks/compose.yml`, the Compose files and `docker/nginx/beyondthearc.conf`.

Returning production to it:

1. In `~/.config/bta-terraform/cloudflare.vars.env`, `TF_VAR_origin_ipv4` back to the CX23's address; with a write token, `infra/terraform/tf.sh cloudflare apply` (three records change).
2. On the CX23, start the scheduler and Grafana (`docker compose … start scheduler grafana`) and `systemctl enable --now bta-db-backup.timer`; `gh variable set DEPLOY_ENABLED --body true`.
3. On the CX33, scale the scheduler to zero, so two schedulers do not generate the same matches.

The CX23 resumes from its frozen data: whatever the CX33 generated since is lost unless it is copied back the same way (a dump of the CX33 restored on the CX23). The data is simulated, so losing days of matches is acceptable; losing the site is not. Meanwhile, no migration that the CX23's backend could not run on.

---

## Local development

Locally, the stack runs on Docker Compose with a base-plus-override pattern:

| File | Purpose |
|---|---|
| `docker-compose.yml` | Base definitions: every service, ports, environment variables, networks, volumes |
| `docker-compose.dev.yml` | Dev overrides: source-mounted volumes, dev build targets, hot reload |
| `docker-compose.prod.yml` | The CX23's overrides: registry images, `NODE_ENV=production`, external volume |

```
docker compose -f docker/docker-compose.yml -f docker/docker-compose.dev.yml --env-file .env up -d --build
```

The `Makefile` wraps these (`make up-dev`, `make down`, `make logs-dev`) and a few database helpers (`make psql`, `make match-progress`, `make reset-failed-matches`). Every published port is bound to loopback (`127.0.0.1:` and `[::1]:`), so the database and Prometheus are never reachable from the network. All services share one bridge network and reach each other by service name: the frontend's `INTERNAL_API_URL` is `http://backend:4000/api`.

The services are the application's (`frontend`, `backend`, `migrate`, `scheduler`, `database`) and the observability stack's (`prometheus`, `loki`, `promtail`, `grafana`, `node-exporter`, `cadvisor`, `blackbox-exporter`). Every third-party image names an exact version (`postgres:18.7`, `grafana/grafana:13.0.13`…), never `latest`; CI's integration tests and boot check use the same `postgres:18.7`.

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

The backend Dockerfile's `migrate` target: the dependency stage with `prisma migrate deploy` as its command. Migrations live in `src/backend/prisma/migrations/`: `0_init` (the baseline, including the SQL Prisma's schema language cannot express: CHECK constraints, partial indexes, and the leaderboard triggers that `20261107160000_drop_leaderboards` later dropped), `1_seed_static_data` (the reference data), then one directory per schema change. `migrate deploy` applies whatever `_prisma_migrations` says is missing, so a change reaches an existing database as well as a new one.

### scheduler — non-root Python

The scheduler's Dockerfile creates a dedicated `appuser` and sets `PYTHONPATH` so the pipeline's imports resolve from its root. On startup it resets matches left `generating` by a crash, then polls; see [`data-pipeline.md`](./data-pipeline.md).

---

## Known limitations

**No staging environment.** A merge to `main` reaches production within minutes. Cluster changes are tried on the lab first, which runs the same k3s release and the same manifests, but not the same data volume or traffic. The CX23 becomes staging in phase 7.

**One node, one database instance.** A host failure is an outage, recovered by provisioning a new server with Ansible, bootstrapping Argo CD and restoring from R2. No high availability, no replica.

**Host configuration is applied by hand.** The Ansible playbooks reproduce each host and `--check --diff` reports drift, but nothing runs them on a schedule or in CI, which holds no server access.

**Cloudflare's ranges are kept by hand** in `infra/terraform/hetzner/main.tf`, and nothing checks them against https://www.cloudflare.com/ips/. A range Cloudflare adds would see its traffic refused by the firewall: a partial outage with no error on our side.
