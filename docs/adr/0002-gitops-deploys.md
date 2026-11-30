# 0002. Deploys pulled by Argo CD and Image Updater, not pushed by CI over SSH

- Status: Accepted
- Decided: 2026-11-27 (Argo CD, #650); 2026-11-28 (Image Updater, #685)

## Context

On the CX23, the last CI job deployed: it held an SSH key with root-equivalent access to
the server and ran `docker/deploy.sh` there. Anyone able to change the workflow could run
anything on production, and the CI runners, persistent and holding the Docker socket, were
part of that trust. What was deployed was whatever the last successful run said.

On k3s (0001) the cluster's API is not exposed to the internet: it is reached through an
SSH tunnel from the maintainer's machine only.

## Decision

The cluster **pulls** its state; CI never connects to it.

- **Argo CD** deploys everything in the cluster from `main`, itself included, as an app of
  apps (`infra/k8s/apps/`). After `bootstrap.sh`, nothing is applied by hand. Argo CD
  prunes and self-heals, so a change made in the cluster by hand is undone.
- **Argo CD Image Updater** deploys the application: every two minutes it picks the most
  recently built image among `main`'s commit tags (`newest-build`, tags of 40 hex
  characters) and writes it into the `app` Application (the `argocd` write-back). The
  migration runs first, as a PreSync hook.
- CI's part ends at pushing images to GHCR, built once, started and scanned before the
  push.

## Alternatives considered

- **CI runs `kubectl apply` or `helm upgrade`.** Simple, but CI needs the cluster's
  credentials and a route to its API, which is what this decision removes.
- **Flux** (not weighed at the time). The same pull model; it would fit this decision
  equally.
- **Image Updater writing back to Git** (a commit per deploy). Git would record each
  deployed digest, at the price of a bot with write access to the repository and a commit
  on `main` for every merge. The `argocd` write-back keeps Git free of it; the overlay's
  pinned digests are the floor a recreated Application starts from.
- **A mutable `main` tag with Image Updater's `digest` strategy** (weighed on 2026-11-29,
  after the decision, against the cache cost below). Fewer moving parts, but the running
  tag no longer names the commit it was built from.

## Consequences

- GitHub holds no credential to the cluster. Rolling back the application is a revert on
  `main`. Pinning an older digest in the overlay does not hold: the updater writes `main`'s
  newest images over it within two minutes.
- A deploy follows a merge by a few minutes: the image build, then the updater's
  two-minute poll. Argo CD reads the repository every few minutes as well; a change that
  must apply at once is followed by a hard refresh of the Application.
- `newest-build` orders images by their creation time, so every image is dated by its
  commit. Setting that date on the whole build (`SOURCE_DATE_EPOCH`) invalidated the layer
  cache of every `WORKDIR` and `COPY`, which cost about four minutes per run; the date is
  now set by a second, label-only build on top of the cached image (#730).
- The deployed digest lives in the Application's spec, not in Git: `kubectl -n argocd get
  application app` is where to read what runs.
