# 0007. Staging on its own k3s cluster, ahead of production

- Status: Proposed
- Decided: own cluster and own Argo CD, 2026-12-15; promotion through staging, not yet

## Context

A merge to `main` reaches production within minutes (0002). Before that, CI starts the
production images on a migrated, freshly seeded database and runs the end-to-end journeys
against them. What CI cannot show is what only a running environment has: a migration over
a database that has lived, a rolling update, the ingress and Cloudflare in front, the
scheduler over days, a change to the manifests themselves.

The CX23 (2 vCPU, 4 GB, 40 GB of disk) is free for this. It cannot hold production's
data, about 20 GB at the end of a season; two leagues stay under 1 GB
(`SEASON_LEAGUE_IDS`).

## Decision

- **Staging is a k3s cluster of its own, with its own Argo CD**, set up from this
  repository as production and the lab are: a `staging` overlay per component and
  `values-staging.yaml`. No network path and no credential links it to production.
- **It runs production's stack without observability**, with the seasons of Corse and
  Bourgogne-Franche-Comté, generated there. It holds no copy of production's data.
- **Production takes an image only after staging has run it.** Staging's Image Updater
  follows `main`'s commit tags, as production's does today. A CI job waits for staging to
  serve the commit, runs the end-to-end journeys against it, and adds a second tag,
  `prod-<sha>`, to the same four images. Production's Image Updater accepts those tags
  only. CI still connects to no cluster: it reads a website and writes to the registry.

## Alternatives considered

- **Production's Argo CD drives both clusters.** One Argo CD instead of two, about 250 MB
  less on the CX23. But staging's API would have to be opened to the CX33, production
  would hold an admin credential to staging, every Application template would need a
  destination, and an Argo CD upgrade could not be tried on staging.
- **Staging follows `main` beside production.** Nothing to build, and nothing gained: both
  receive a faulty change at the same time.
- **Staging on demand, running a branch before its merge.** Production keeps its pace, but
  staging protects only the changes someone thought of sending there, and CI would have to
  publish images of unmerged branches.
- **A person approves each promotion.** Stricter, at several merges a day for one
  maintainer. It can be added to the same job later (a GitHub environment with a required
  reviewer).

## Consequences

- A deploy to production takes longer: staging's poll and rollout, then the journeys.
- Staging down, or the journeys failing on it, stops production's deploys. Adding the tag
  by hand is the way past, and has to be documented with the job.
- The gate covers images. The manifests under `infra/k8s` still reach both clusters from
  `main` together; holding production's back needs a branch or a tag of its own, and is
  left for later.
- The job has to know which commit staging serves, so the application must say it.
- `ghcr-cleanup.yml` must keep the images production runs, even when promotion has stopped
  for more commits than it keeps.
- A second cluster has its own Sealed Secrets key, its own sealed secrets and its own
  certificate to look after.
- Memory is estimated at about 2.1 of 3.7 GB, from the lab's and the CX33's figures. It is
  measured on the CX23 before anything depends on staging; 75 % is the limit 0001 set.
