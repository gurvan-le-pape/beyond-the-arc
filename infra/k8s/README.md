# Kubernetes

The platform on Kubernetes: production on `bta-prod-k3s` (the CX33, see
`../ansible/README.md`) since 2026-11-30, and the lab on the maintainer's machine, where
changes are tried first. Why k3s, and how it was measured before production moved, is in
`docs/adr/0001-k3s-single-node.md`.

**What production runs is on the branch `v0`**, its own copy of this folder: the released
site, its database, the restore scripts, its alert rules. Read and run those from a checkout
of it. This branch holds V1, and the platform both share.

The lab is k3s in Docker, through k3d, shaped like the production host: one server node
and no agent, capped at the CX33's 8 GB, with the k3s release the host will run
(`lab/cluster.yaml`). Running the same distribution as production, rather than kind's
upstream Kubernetes, means the lab exercises what production will: k3s's bundled
Traefik, ServiceLB, local-path storage and metrics-server, and its SQLite datastore.

| Path | What it is |
|---|---|
| `Dockerfile` | the tools image: k3d, kubectl, Helm, the Argo CD CLI, kubeseal, kubeconform, each pinned and checked by sha256 |
| `k.sh` | runs one of those tools in that image |
| `validate.sh` | validates the manifests with kubeconform |
| `lab/cluster.yaml` | the lab cluster, as k3d's configuration |
| `tunnel.sh` | production's or staging's API through SSH, and its kubeconfig |
| `bootstrap.sh` | installs Argo CD and hands it the root Application |
| `root.yaml` | the root Application, which renders `apps/` |
| `apps/` | the app of apps: a chart with one Application per component; `values-production.yaml` and `values-staging.yaml` are what those two run |
| `argocd/values.yaml` | the argo-cd chart's values, for the install and for every sync after it |
| `v1/` | the application, V1, on staging only: its three programs, its PostgreSQL, the Job that migrates it and that database's backups |
| `season-job.yaml` | one run of the engine's `season`, by hand (`docs/operations.md`) |
| `sealed-secrets-key.sh` | backs up the Sealed Secrets controller's keys, encrypted, here and on R2 |
| `issuers/` | the certificate issuers, and per cluster the Cloudflare token they use, sealed |
| `observability/` | Grafana, Loki, the blackbox exporter, Alloy and the scrape targets: a base and one overlay per cluster |
| `apps/values/` | the values of a chart Application, read by it and by `validate.sh` |
| `arc/` | the GitHub App credentials the runner scale set uses, sealed |

## Running it

The tools run only through `k.sh`, in the image built from `Dockerfile`; nothing is
installed on the machine. The container runs as the calling user, on the host network,
from this directory, with the whole repository mounted (`observability/` reads
production's files under `docker/config/`):

```bash
infra/k8s/k.sh k3d cluster create --config lab/cluster.yaml
infra/k8s/k.sh kubectl get pods -A
infra/k8s/k.sh k3d cluster stop bta-lab      # keeps the cluster, frees its memory
infra/k8s/k.sh k3d cluster start bta-lab
infra/k8s/k.sh k3d cluster delete bta-lab    # the cluster and everything in it
```

| Endpoint | Host address |
|---|---|
| API server | `https://127.0.0.1:6550` |
| Traefik, HTTP and HTTPS | `127.0.0.1:8080`, `127.0.0.1:8443` |

All three listen on loopback only. Ports 80 and 443 are left to whatever else runs on the
machine; production's node takes them directly, with no load balancer in front, so k3d's
load balancer container is disabled and the ports map straight to the server node.

State is kept outside the repository, at the same paths inside the container as on the
machine:

- `~/.config/bta-k8s/kubeconfig`: the lab's kubeconfig, which `k3d cluster create`
  writes and every tool reads (`KUBECONFIG`). It holds the cluster's admin credentials.
- `~/.config/bta-k8s/.k3d-*`: the files k3d mounts into the node (a `/proc/meminfo`
  reporting 8 GB, so that the kubelet sees the cap). The Docker daemon resolves those
  bind mounts on the machine, which is why the directory is mounted at its own path.
- `~/.config/bta-k8s/argocd/config`: the Argo CD CLI's login, once `argocd login` has
  run; it holds a session token.
- `~/.cache/bta-k8s`: Helm's cache.

Only `k3d` gets the Docker socket, which it needs to create the node containers; kubectl,
Helm and the others reach the cluster through the API server alone. k3d's helper image
(`k3d-tools`) is pinned by digest in `k.sh`, since k3d otherwise pulls it by tag.

## Production

`bta-prod-k3s`, the CX33, runs k3s from the Ansible role (`../ansible/README.md`) and is
driven from here like the lab, with `BTA_CLUSTER=production` in front of `k.sh` and of
the scripts that call it. Its API is not exposed: `tunnel.sh` forwards it over SSH.

```bash
infra/k8s/tunnel.sh kubeconfig                    # once, and after k3s's certificates change
infra/k8s/tunnel.sh up                            # 127.0.0.1:16443, in the background
BTA_CLUSTER=production infra/k8s/k.sh kubectl get nodes
infra/k8s/tunnel.sh down
```

`bta-staging-k3s`, the CX23, is reached the same way with `BTA_CLUSTER=staging`, in front
of `tunnel.sh` as well, which otherwise means production. Its tunnel is on
127.0.0.1:16444, so both can be up at once. It runs V1 (`v1/staging/`) at
`staging.beyondthearc.app`, without observability or ARC (`apps/values-staging.yaml`).

`k.sh` reads `~/.config/bta-k8s/<cluster>.kubeconfig` (contexts named `bta-prod` and
`bta-staging`), refuses `k3d`, and stops if the tunnel is down. `bootstrap.sh` hands root
`apps/values-production.yaml`, which switches off what production does not run: the ARC
runners, until CI builds images without the Docker socket.

Production's Argo CD follows the branch `v0`, the released site, and staging's and the
lab's follow `main`, the next version. A merge on `main` touching `infra/k8s` reaches
production in no way; one on `v0` reaches it at once, with no staging before it. Production
is bootstrapped from a checkout of `v0`, by the `bootstrap.sh` there, which reads Argo CD's
version, its values and `root.yaml` from the files beside it. `main`'s refuses production.

### The Sealed Secrets keys

Every sealed file is encrypted to one cluster's controller key, which exists nowhere
else: the lab's sealed files mean nothing to production, and a cluster lost without its
key means sealing everything again. The controller makes no new key on its own
(`keyrenewperiod: "0"`), so one backup stays valid until a rotation done by hand:

```bash
BTA_CLUSTER=production infra/k8s/sealed-secrets-key.sh
```

It encrypts the key Secrets with age to the database backups' public key and keeps them
in `~/.config/bta-k8s/` and under `sealed-secrets/<cluster>/` in the `bta-db-backups`
bucket, outside its lifecycle rules, then checks that the R2 copy decrypts to what was
exported. How to restore them is at the top of the script.

## Argo CD

Argo CD deploys everything in the cluster from this repository, itself included. After
`bootstrap.sh`, nothing is applied by hand except `root.yaml`:

```
root (root.yaml, applied by bootstrap.sh)
└── renders apps/, a chart of Applications
    ├── argocd: the argo-cd chart, with argocd/values.yaml
    ├── cnpg: the CloudNativePG operator chart (namespace cnpg-system)
    ├── barman-cloud: the Barman Cloud Plugin chart, CloudNativePG's backups to an object store (namespace cnpg-system)
    ├── v1: v1/<cluster>/, web, api, engine, the PostgreSQL Cluster and its backups, on staging only (namespace v1)
    ├── image-updater: Argo CD Image Updater, which moves v1 to the newest images, on staging only (namespace argocd)
    ├── cert-manager: the cert-manager chart, with its CRDs (namespace cert-manager)
    ├── sealed-secrets: the Sealed Secrets controller chart (namespace kube-system)
    ├── issuers: issuers/<cluster>/, the two ClusterIssuers and the sealed Cloudflare token
    ├── kube-prometheus-stack: the operator, Prometheus, node-exporter, kube-state-metrics (namespace monitoring)
    ├── observability: observability/<cluster>/, Grafana, Loki, blackbox, Alloy, scrape targets (namespace monitoring)
    ├── arc-controller: the Actions Runner Controller chart (namespace arc-systems)
    └── arc-runners: the bta-lab runner scale set chart, and arc/ (namespace arc-runners)
```

`bootstrap.sh` installs the argo-cd chart once, at the version in `apps/values.yaml`,
rendered by `helm template` and applied server-side, then applies `root.yaml`. From then
on the `argocd` Application keeps Argo CD from the same chart version and values file, so
a change to Argo CD is a commit. It is not a Helm release: `helm list` shows nothing, and
nothing should be installed with `helm install`, since Argo CD would then share those
objects with a release record that goes stale.

Every Application syncs automatically, prunes what Git no longer declares, and reverts
what was changed in the cluster by hand (`selfHeal`). The Applications carry no
finalizer: deleting one stops Argo CD managing its objects and leaves them running.

```bash
infra/k8s/k.sh ./bootstrap.sh                 # install, root follows main
infra/k8s/k.sh ./bootstrap.sh <branch>        # root and every Application follow a pushed branch
infra/k8s/k.sh kubectl -n argocd get applications
```

A branch is tried whole: `bootstrap.sh <branch>` points root at it and passes it to the
apps chart as `targetRevision`, which every Application reads. Argo CD reads the
repository from GitHub, so the branch must be pushed; running `bootstrap.sh` again with no
argument goes back to `main`, or to `v0` on production.

The web interface and the CLI go through a port-forward; the `admin` account is the only
login (no Dex):

```bash
infra/k8s/k.sh kubectl -n argocd port-forward svc/argocd-server 8081:443   # https://127.0.0.1:8081
infra/k8s/k.sh argocd admin initial-password -n argocd
```

The lab leaves out what the app of apps does not use: Dex, notifications and the
ApplicationSet controller (scaled to zero; its CRD stays, as the chart installs it).

## Database

PostgreSQL runs under the CloudNativePG operator, which turns the `Cluster` in
`v1/base/database.yaml` into a pod, its volume, its services (`database-rw` for read-write)
and its Secrets. It is the release production runs, PostgreSQL 18.7, as one instance.
CloudNativePG creates the `btadb` database, owned by the `bta` role, and writes that role's
credentials and connection strings to the `database-app` Secret; the `postgres` superuser has
no password and is reached only from inside the pod.

The Job `migrate` (`v1/base/migrate.yaml`) applies the migrations of `apps/api` as `bta`, at
every deploy: once the database is healthy, and before the programs are updated, which wait
for it to succeed. A migration that fails therefore stops the deploy with the old programs
running. Argo CD tries again ten times, each time with a new Job, whose log then says only
`P3009`: Prisma refuses to go on until someone has looked. PostgreSQL's log has the error:

```bash
BTA_CLUSTER=staging infra/k8s/k.sh kubectl -n v1 logs database-1 -c postgres | grep '"ERROR"'
```

The file is merged and cannot change. Correct what stopped it, the data or a lock, undo by
hand what it had already done if it has no `BEGIN`, then mark it as undone:

```bash
BTA_CLUSTER=staging infra/k8s/k.sh kubectl -n v1 exec database-1 -c postgres -- psql -d btadb \
  -c "UPDATE _prisma_migrations SET rolled_back_at = now() WHERE finished_at IS NULL"
```

It runs again at the next sync. After its ten tries, Argo CD waits for another commit: start
one by hand.

```bash
BTA_CLUSTER=staging infra/k8s/k.sh kubectl -n argocd patch application v1 \
  --type merge -p '{"operation":{"sync":{}}}'
```

After a change to the database's own settings, the first tries of a sync can fail while it
restarts: the programs wait for a healthy database.

It holds the real leagues, committees and clubs until the engine writes a season. The API
logs in as `bta_api`, which only reads. The engine will as `bta_engine`, which writes the
seasons and never leagues, committees or clubs. Their passwords are the sealed
`database-api` and `database-engine` Secrets. What each may do is
`apps/api/prisma/rights.sql`, whole: the Job applies it at every run, after the migrations.

**After a restore, run that Job again** with the sync above, before the programs start. A
dump restored without its rights leaves both roles with none, and no migration is left to
give them back.

It archives its WAL continuously and takes a base backup every Monday, through the Barman Cloud
Plugin, to `v1/` in the bucket `bta-staging-db-backups` (`v1/staging/object-store.yaml`). Any point in the last 14 days can be
restored; the plugin deletes what is older. The bucket is staging's alone. An R2 token is limited to buckets, not to folders, so a
folder in `bta-db-backups` would have given staging a key able to delete production's
backups. Tried on 2026-12-28 with staging's key on a harmless object beside production's
backups: reading, listing, writing and deleting were each refused, `AccessDenied`.

Nothing alerts when these backups stop, since staging has no monitoring. Look at both: the
base backups, and whether the log is still archived, which a completed backup does not say.
Archiving that fails keeps its log on the server's disk.

```bash
BTA_CLUSTER=staging infra/k8s/k.sh kubectl -n v1 get backups
BTA_CLUSTER=staging infra/k8s/k.sh kubectl -n v1 get cluster database \
  -o jsonpath='{.status.conditions[?(@.type=="ContinuousArchiving")]}'
```

A `Cluster` deleted and created again refuses to archive until `v1/` is emptied in the
bucket: it takes no folder another one has written.

No script proves these backups restore: `restore-test-cnpg.sh`, on `v0`, knows only
production's database.

## Application

### V1's programs

`v1/base/` holds `web` (the site, port 3000), `api` (port 4000) and `engine` (its `match`
command; `/health` and `/metrics` on port 9100, for the cluster only). `v1/staging/` adds the
Ingress, the image digests, the `app` ConfigMap and the sealed `sentry` Secret, the addresses
the API and the engine send their errors to (`v1/staging/sentry.sealed.yaml`). A program reads
its address when it starts, so a changed one counts from its next start. Without the Secret
both run the same and send nothing.

The images are the ones CI built, started and pushed for a commit, tagged with its SHA. They
are public on GHCR, so the cluster pulls them with no credential. Argo CD Image Updater
(`apps/templates/image-updater.yaml`) moves the cluster to the newest by itself: every two
minutes it finds the most recently built (`imageUpdater.allowTags` in `apps/values.yaml`) and
writes the four images into the `v1` Application, not into Git. The digests in
`v1/staging/kustomization.yaml` are the floor a recreated Application starts from, until the
updater's next pass. `argocd app get v1` shows the commit deployed.

- "Most recently built" is the image's creation date, which CI sets to the commit's
  timestamp in a second build that adds only a label, so the layers and their cache do not
  depend on it (`.github/actions/build-images`). Re-running an older
  commit's pipeline therefore deploys nothing: a rollback is a revert.
- It writes the tag, not the digest. A commit's tag is pushed once, by CI, for that
  commit.

Every pod runs as its image's non-root user, with a read-only root filesystem (an
`emptyDir` for what it must write), no capability, the default seccomp profile and no service
account token. `web` and `api` update one pod at a time, the new one ready before the old one
stops, and a stopping pod keeps serving for five seconds while it leaves the Service.

The Ingress (`v1/staging/ingress.yaml`) sends `/api`, the API and its Swagger UI, to `api` and
everything else to `web`. Plain HTTP is redirected to HTTPS (`traefik/helmchartconfig.yaml`),
and every response carries the security headers (`v1/base/security-headers.yaml`).

The lab runs the platform without an application: V1 has no overlay for it yet.

## Certificates

cert-manager issues certificates from Let's Encrypt by DNS-01. The lab uses its staging
CA (`issuers/base/letsencrypt-staging.yaml`): the real ACME flow, with rate limits far above
production's, and a certificate no browser trusts. To prove the name, it
writes an `_acme-challenge` TXT record through Cloudflare's API and removes it once the
CA has checked it, so the lab needs no public address and no inbound port. Those records
are not in Terraform's state, and a Cloudflare plan stays empty. cert-manager renews a
certificate before it expires.

```bash
BTA_CLUSTER=staging infra/k8s/k.sh kubectl -n v1 get certificate,order
```

The Cloudflare token can edit DNS records on the `beyondthearc.app` zone and nothing
else, and expires on 2027-02-25. It is in Git only sealed (`issuers/lab/cloudflare-api-token.sealed.yaml`):
encrypted to the Sealed Secrets controller's public key, so only that controller, in
this cluster, can decrypt it, and only into the `cloudflare-api-token` Secret in
`cert-manager` (the name and namespace are part of the encryption). The plain token
stays on the maintainer's machine, in `~/.config/bta-k8s/cloudflare-dns.env`
(`CLOUDFLARE_API_TOKEN=…`, mode 600).

The controller generates its key in the cluster. A new cluster has a new key and cannot
open what the old one sealed, so after `k3d cluster create`, or with a new token, seal it
again and commit the file, on `v0` for production and on `main` for the others:

```bash
cd infra/k8s && ./k.sh sh -c ". $HOME/.config/bta-k8s/cloudflare-dns.env &&
  kubectl create secret generic cloudflare-api-token --namespace cert-manager \
    --from-literal=api-token=\"\$CLOUDFLARE_API_TOKEN\" --dry-run=client -o json |
  kubeseal --format yaml" > issuers/lab/cloudflare-api-token.sealed.yaml
```

The plain Secret exists only in that pipe; kubeseal fetches the public key from the
controller through the API server. The header comment of the sealed file is written by
hand.

Production has the same two issuers and the same token, sealed to its own key in
`issuers/production/` (the command above with `BTA_CLUSTER=production` and that path),
plus a use for the second one: `letsencrypt-production` (`issuers/base/`), the CA
browsers and Cloudflare's Full (strict) mode trust, for the
real names. Its rate limits are real, so a new name or setting is tried on staging first.
The token's expiry, 2027-02-25, is then production's too: replace it and reseal both
before that date. Staging has a token of its own, `bta-staging-cert-manager`, sealed in
`issuers/staging/`, with the same expiry.

## Observability

Prometheus under its operator (kube-prometheus-stack), with a `ServiceMonitor` for the API, a
`PodMonitor` for the engine and two `Probe`s through the blackbox exporter; Grafana; Loki; and
Alloy, which ships every pod's logs through the API server. No cluster has run it against V1
yet, and it has no alert rule: production watches the released site with the files of `v0`.

`observability/base/kustomization.yaml` builds its ConfigMaps from `docker/config/`:
Grafana's provisioning, Loki's configuration and the blackbox modules. That needs Kustomize
to read outside its directory, which Argo CD allows (`argocd/values.yaml`,
`kustomize.buildOptions`) and `validate.sh` passes. A rule or a dashboard relies on these
names: the API's scrape job is `api` (a `ServiceMonitor` takes the Service's name) and the
engine's `engine`, the probe jobs are `blackbox-http` and `blackbox-tcp`, a `prometheus`
Service fronts the operator's Prometheus, and Alloy labels logs with `service`, the pod's
`app.kubernetes.io/name`, so `{service="api"}` finds the API's logs. Grafana's datasources get
production's UIDs.

Left out of the chart: Grafana (the one above), Alertmanager and the default rules (the
alerting is Grafana's, as in production), and the scrape targets k3s does not have
(etcd, scheduler, controller-manager, kube-proxy). Out as well, the API server's and the
kubelet's own `/metrics`: k3s runs both in one process, and those two carried 129,000 of
140,000 series and took Prometheus from 101 to 559 MiB, for histograms nothing here
reads.

No notification leaves the lab: SMTP is off there.

```bash
infra/k8s/k.sh kubectl -n monitoring port-forward svc/grafana 3001:3000   # http://127.0.0.1:3001, admin
infra/k8s/k.sh kubectl -n monitoring port-forward svc/prometheus 9090:9090
```

The admin password is generated on the maintainer's machine
(`~/.config/bta-k8s/grafana-admin.env`, `GRAFANA_ADMIN_PASSWORD=…`, mode 600) and sealed
in `observability/lab/grafana-admin.sealed.yaml`, resealed like the Cloudflare token.
Production's is its own, generated the same way into
`~/.config/bta-k8s/grafana-admin-production.env` and sealed to production's key in
`observability/production/grafana-admin.sealed.yaml` (`BTA_CLUSTER=production`).

## Runners

GitHub Actions runners from the Actions Runner Controller (ARC): the controller
(`arc-controller`), and one runner scale set (`arc-runners`, values in
`apps/values/arc-runners.yaml`), registered on the repository as `bta-lab`. A listener
pod holds a long-poll session with GitHub; when a job with `runs-on: bta-lab` is queued,
the controller creates a runner pod for it and deletes the pod when the job ends. None
run at rest, two at most. The runner pod runs the job in its own container: no Docker
daemon, no Kubernetes API token, no capability.

That is the opposite of the current runners (`docs/ci-cd.md`, Runners): four persistent
containers on the same machine, holding the host's Docker socket, which is root on it.
An ephemeral runner leaves nothing from one job to the next, and a job that escapes its
container reaches a pod with no privilege rather than the Docker daemon. What CI still
needs from Docker (building and starting the images) is not solved here; it is the next
step of moving CI to these runners.

Only `.github/workflows/lab-runner.yml` targets `bta-lab`, by hand. It needs the lab up;
without it, the job waits in GitHub's queue.

```bash
gh workflow run lab-runner.yml
infra/k8s/k.sh kubectl -n arc-runners get pods -w
```

The scale set authenticates as a GitHub App, `bta-arc-lab`, installed on this repository
only, with Administration write (the narrowest permission GitHub offers for repository
runners; it also covers the repository's settings, so the key is a secret to guard) and
no webhook. The controller exchanges the App's key for one-hour installation tokens. The
id, installation id and key are in Git only sealed (`arc/arc-github-app.sealed.yaml`); the
plain files are `~/.config/bta-k8s/arc-app.env` (`ARC_APP_ID=…`, `ARC_INSTALLATION_ID=…`)
and `~/.config/bta-k8s/arc-app.pem`, mode 600. To seal them again:

```bash
cd infra/k8s && ./k.sh sh -c ". $HOME/.config/bta-k8s/arc-app.env &&
  kubectl create secret generic arc-github-app --namespace arc-runners \
    --from-literal=github_app_id=\"\$ARC_APP_ID\" \
    --from-literal=github_app_installation_id=\"\$ARC_INSTALLATION_ID\" \
    --from-file=github_app_private_key=$HOME/.config/bta-k8s/arc-app.pem \
    --dry-run=client -o json |
  kubeseal --format yaml" > arc/arc-github-app.sealed.yaml
```

ARC's charts are published only to an OCI registry, which Argo CD reads as a repository
declared in `argocd/values.yaml` (public, no credentials).

## Validation

`validate.sh` checks what reaches the cluster with kubeconform in strict mode: an unknown
or misspelt field is an error, not a field the API server would silently drop. That is
the plain manifests (`root.yaml`, `arc/`), the `apps/` chart as `helm
template` renders it for each cluster, `v1/`, `observability/` and `issuers/` per cluster as
`kubectl kustomize` builds them,
and each upstream chart an Application installs (argo-cd with `argocd/values.yaml`,
cloudnative-pg, cert-manager, sealed-secrets, kube-prometheus-stack with
`apps/values/kube-prometheus-stack.yaml`, ARC's two charts with theirs), at the version `apps/values.yaml` pins.
Kubernetes' own kinds are checked against the schemas of the cluster's version, read from
the k3s image tag in `lab/cluster.yaml`, from `yannh/kubernetes-json-schema`; custom
resources (`Application`, `Cluster`, `ClusterIssuer`, `SealedSecret`, `ServiceMonitor`,
`Probe`, `AutoscalingRunnerSet`) against `datreeio/CRDs-catalog`; both at pinned commits. `CustomResourceDefinition` itself
is skipped: its schema is recursive, so no standalone file exists for it, and the CRDs
come unchanged from upstream charts.

```bash
infra/k8s/k.sh ./validate.sh
```

CI takes the same image, built if it is missing, and runs it (`scripts/ci/lint-infra.sh`), with a network for the
build and for the schemas, and with no access to any cluster.

## Memory baseline

The empty cluster, measured on 2026-11-27, ten minutes after `k3d cluster create`, with
nothing installed beyond what k3s bundles (CoreDNS, Traefik, ServiceLB, local-path,
metrics-server):

| Measure | Value |
|---|---|
| node working set (`kubectl top node`, `docker stats`) | 761 MiB of 8 GiB (9 %), steady between 759 and 778 MiB over a minute |
| of which the pods (`kubectl top pods -A`) | 64 MiB; the rest is the k3s process (API server, kubelet, containerd, SQLite) |
| node cgroup, page cache included | 1.54 GiB (673 MiB anonymous, 814 MiB file) |
| CPU at rest | about 50 millicores |

With Argo CD (`bootstrap.sh`, ten minutes after it):

| Measure | Value |
|---|---|
| node working set | 1.73 GiB of 8 GiB (21 %), +0.97 GiB, steady over a minute |
| of which Argo CD's pods | 246 MiB: application controller 138, repo server 74, server 27, Redis 6 |
| the rest of the increase | the k3s process (1.05 GiB resident), whose API server now serves Argo CD's CRDs and its watches, and the file cache of the pulled images |
| node cgroup, page cache included | 2.95 GiB (1.22 GiB anonymous) |
| CPU at rest | about 85 millicores |

With the released site's database restored (the 2026-11-27 dump: 8.8 GB on disk), at rest
after autovacuum had finished with `match_events`:

| Measure | Value |
|---|---|
| node working set | 6.89 GiB of 8 GiB (86 %); `database-1` alone 5.1 GiB |
| anonymous memory (what cannot be reclaimed) | 1.45 GiB |
| page cache | 6.25 GiB, 5.2 GiB of it active: the database's files |
| during the restore | the node reached its 8 GiB limit and the kernel reclaimed page cache (109,000 times at the limit, no OOM kill) |

The working set counts the active page cache, so with a database larger than the memory
it settles near the limit whatever the load: it measures the cache, not what the platform
needs. Anonymous memory is the figure that cannot be given back.

With the released site, over three minutes at rest, no match due:

| Measure | Value |
|---|---|
| its API, its pages, its engine | 88 to 99 MiB, 127 to 130 MiB, 42 MiB |
| node working set | 5.22 GiB of 8 GiB (65 %), the kernel having given back database cache since |
| anonymous memory | 1.81 GiB, +0.36 GiB for the application |

The requests are those figures rounded up; the limits leave room for load, which a later
stage measures.

With cert-manager, Sealed Secrets and the Ingress, a minute after the certificate was
issued:

| Measure | Value |
|---|---|
| cert-manager (controller, cainjector, webhook) | 32, 33, 12 MiB |
| Sealed Secrets controller | 11 MiB |
| Traefik, now serving the Ingress | 113 MiB |
| node working set | 3.66 GiB of 8 GiB |
| anonymous memory | 2.03 GiB (25 %) |

With the observability stack, at rest:

| Measure | Value |
|---|---|
| Prometheus, Grafana, Loki, Alloy | 101, 126, 101, 53 MiB |
| operator, kube-state-metrics, blackbox, node-exporter | 32, 24, 23, 13 MiB |
| all of `monitoring` | 473 MiB |
| the k3s process (resident) | 1.66 GiB, from 1.05 with Argo CD alone: the API server holds the operator's CRDs and serves more watches |
| Argo CD's application controller (resident) | 395 MiB, watching the added resources |
| node working set | 5.14 GiB of 8 GiB |
| anonymous memory | 2.97 GiB (37 %) |

Every later stage of the lab is measured against these figures. The phase's no-go
threshold is idle anonymous memory above 75 % of the 8 GiB, 6 GiB, on the node's cgroup
(`anon` in `memory.stat`). Not the working set: with a database larger than the memory,
the page cache fills it to near the limit at any load, so a working-set threshold would
fail on the cache, which the kernel gives back, and say nothing about what the platform
holds. The working set stays in the tables as the figure tools report. The figures
are k3s inside a Docker container on WSL 2; k3s directly on the CX33 shares neither, so
they place the platform's cost, not production's to the megabyte.

## Versions

| Component | Version | Where |
|---|---|---|
| k3s | v1.37.2+k3s1 | `lab/cluster.yaml` (by digest) |
| k3d | 5.9.0 | `Dockerfile`, `k.sh` (its `k3d-tools` image) |
| kubectl | 1.37.2 | `Dockerfile`, within one minor version of k3s |
| Helm | 4.3.2 | `Dockerfile` |
| Argo CD | 3.6.3, chart 10.20.0 | `apps/values.yaml` (chart); `Dockerfile` (CLI, same release) |
| CloudNativePG | 1.30.2, chart 0.29.2 | `apps/values.yaml` |
| Argo CD Image Updater | v1.5.0, chart 1.5.0 | `apps/values.yaml` |
| PostgreSQL | 18.7 (`minimal` image) | `v1/base/database.yaml` (by digest) |
| cert-manager | v1.21.3 (chart of the same version) | `apps/values.yaml` |
| Sealed Secrets | 0.41.2, chart 2.22.0 | `apps/values.yaml` (chart); `Dockerfile` (kubeseal, same release) |
| Traefik | k3s's bundled chart (41.6.1) | the k3s release |
| kube-prometheus-stack | chart 94.2.0 (operator v0.95.2) | `apps/values.yaml` |
| Grafana, Loki, blackbox exporter | 13.0.13, 3.7.1, 0.29.1, production's | `observability/` (by digest) |
| Alloy | v1.22.0 | `observability/base/alloy.yaml` (by digest) |
| Actions Runner Controller | 0.15.1, both charts | `apps/values.yaml` |
| Actions runner | 2.338.2 | `apps/values/arc-runners.yaml` (by digest) |
| kubeconform | 0.8.0 | `Dockerfile`; schemas at the commit in `validate.sh` |

A version changes by editing the file, with the sha256 its release publishes; a new k3s
release also moves kubectl, and the schema commit if it predates that release.
