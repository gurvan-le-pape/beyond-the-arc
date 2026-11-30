# 0001. Production on single-node k3s, not Docker Compose

- Status: Accepted
- Decided: 2026-11-25; latency gate passed 2026-11-28; cutover 2026-11-30
- Carried out by: #643–#648 (Ansible), #649–#660 (lab), #661–#689 (production)

## Context

Production ran on one Hetzner CX23 (2 vCPU, 4 GB) under Docker Compose, deployed by a CI
job that opened a root-equivalent SSH session and ran `docker/deploy.sh`, a reconciler
written for this project. It worked, and it had three costs:

- **Every deploy was an outage.** Compose replaces a container by stopping it, then
  starting the new one: each `main` deploy turned visitors away for 21–37 seconds (30–58
  requests, measured on the CX23's nginx log on 2026-11-27).
- **CI held the keys to production**, and a home-made script decided what "deployed"
  meant.
- **The host had no headroom.** 1.8 of 3.7 GB used at rest and about 3.1 at peak, with
  PostgreSQL, the Next.js renderer and the observability stack competing for two vCPUs.

The project is also a portfolio for platform engineering, so the platform itself is part
of what it shows. That is a reason to choose Kubernetes only if it also earns its place on
the measurements below, which is why the decision came with a go/no-go gate.

## Decision

Run production on **k3s, one server node, on a Hetzner CX33** (4 vCPU, 8 GB), installed by
an Ansible role, with everything in the cluster deployed by Argo CD from this repository
(0002). The CX23 stays a rollback until it is rebuilt as staging.

Kept only if it passes, and dropped if it later fails, the same three criteria:

| Criterion | Threshold | Measured |
|---|---|---|
| Memory at rest | anonymous memory < 75 % of the node | 39 % in the lab (3.15 of 8 GiB) |
| Restore | a production backup restores with equal row counts | equal; 270 s (dump), 216 s (0003's base backup) |
| Latency | no page median or p95 worse than the CX23, same data, same path | page p95 126–130 ms against 194–300 ms; API equal |

The latency gate compared the two production setups through Cloudflare on 2026-11-28,
interleaved runs, server-side times from each proxy's log; the CX33 ran at 8 requests per
second against the CX23's 7.1–8.6 including its live traffic.

## Alternatives considered

- **Keep Compose, add Ansible.** Cheapest and simplest, and Ansible was done regardless
  (#643–#648). It leaves the deploy outage and the push deploy, and teaches nothing new.
- **Docker Swarm or Nomad** (not weighed at the time). Rolling updates with less to run,
  but neither has operators of the kind relied on here: CloudNativePG, cert-manager.
- **Upstream Kubernetes through kubeadm** (not weighed at the time). More to install and
  run on one node; k3s ships what a single node needs (Traefik, ServiceLB, local-path
  storage, metrics-server) and runs on SQLite instead of etcd.
- **Several nodes for high availability.** Rejected for production on cost; the database
  would need replication too. Rehearsed only in the lab.

## Consequences

- Deploys are rolling updates: the new pod is ready before the old one stops.
- k3s and the platform components were estimated at 1.9–2.9 GB more than Compose, which is
  what sized the CX33; k3s alone measured 1.1 GiB on it. The server costs more than the
  CX23.
- One node is still one node: a host failure is an outage, recovered by rebuilding with
  Ansible and restoring from R2 (0003).
- More moving parts to keep current: k3s, Argo CD, CloudNativePG, cert-manager, Sealed
  Secrets, kube-prometheus-stack. Their versions are pinned in `infra/k8s`.
- The lab on the maintainer's machine (k3d, same k3s release, capped at 8 GB) is where
  changes are tried before production.
