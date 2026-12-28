# Architecture decision records

One decision per file: the context it was made in, what was decided, the alternatives
weighed, and what follows from it. A record is not edited once accepted, except for its
status; a later decision that reverses it gets a record of its own, and the old one is
marked superseded by it. What the platform looks like now is in `docs/infrastructure.md`;
these records say why. A path named in a record is that of its date, and may only exist on the
branch `v0` today.

| # | Decision | Status | Decided |
|---|---|---|---|
| [0001](0001-k3s-single-node.md) | Production on single-node k3s, not Docker Compose | Accepted | 2026-11-25, gate passed 2026-11-28 |
| [0002](0002-gitops-deploys.md) | Deploys pulled by Argo CD and Image Updater, not pushed by CI over SSH | Accepted | 2026-11-27 / 2026-11-28 |
| [0003](0003-cloudnativepg-backups-r2.md) | PostgreSQL under CloudNativePG, backed up to R2 by the Barman Cloud Plugin | Accepted | 2026-11-28 |
| [0004](0004-terraform-state-and-tokens.md) | Terraform over the existing accounts, state on R2, read-only tokens by default | Accepted | 2026-11-26 |
| [0005](0005-secrets-sops-and-sealed-secrets.md) | SOPS with age for Ansible, Sealed Secrets in the clusters | Accepted | 2026-11-26 / 2026-11-27 |
| [0006](0006-no-client-ips.md) | No client IP addresses in the cluster's logs | Accepted | 2026-11-28 |
| [0007](0007-staging-ahead-of-production.md) | Staging on its own k3s cluster, ahead of production | Accepted | 2026-12-15 |
| [0008](0008-live-match-engine.md) | A match engine that plays matches live, on the wall clock | Accepted | 2026-12-18 |

Records 0001 to 0006 were written on 2026-11-30, after the decisions; each gives the date it was
made and the pull requests that carried it out. Their alternatives are compared on their
merits; one that was not weighed when the decision was made is marked so.
