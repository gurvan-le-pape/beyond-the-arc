# 0005. SOPS with age for Ansible, Sealed Secrets in the clusters

- Status: Accepted
- Decided: 2026-11-26 (SOPS, #643); 2026-11-27 (Sealed Secrets, #657)

## Context

Secrets have two consumers here. Ansible runs from the maintainer's machine and needs the
backup token and similar values on the hosts. Argo CD (0002) applies the clusters from Git
and needs their Secrets there too, with no one applying them by hand. The repository is
public, and there is no secret store to run or pay for.

## Decision

- **Ansible: SOPS with age.** Secret variables are committed encrypted to the maintainer's
  age key and decrypted on the maintainer's machine when a playbook runs. The hosts never
  hold the private key.
- **Kubernetes: Sealed Secrets.** A Secret is sealed with the cluster controller's public
  key (`kubeseal`) and committed; only that controller can decrypt it, inside the cluster,
  when Argo CD applies it.
- **The controller makes no new key on its own** (`keyrenewperiod: "0"`), so one backup of
  its key stays valid until a rotation done by hand. The key is backed up by
  `sealed-secrets-key.sh`, encrypted with age to the database backups' recipient, on the
  maintainer's machine and on R2; restoring it was tested.

## Alternatives considered

- **SOPS in the clusters too**, through an Argo CD plugin such as KSOPS (not weighed at
  the time). One tool everywhere, but the cluster would hold an age private key able to
  decrypt every SOPS file, Ansible's included.
- **External Secrets with a vault** (HashiCorp Vault, a cloud secret manager; not weighed
  at the time). The standard at scale; here it would be one more service to run, or to pay
  for, holding eight values.
- **Secrets applied by hand.** Outside Git, so outside what Argo CD reconciles, and lost
  with the cluster.

## Consequences

- Every sealed file is bound to one cluster: the lab and production seal the same value
  separately, and a cluster rebuilt without its key backup means sealing everything again.
- Leaving key renewal on would have made the backup stale after 30 days; with it off,
  rotation is a manual task.
- Two tools to know, each fitted to where its secret is decrypted: the maintainer's
  machine for Ansible, the cluster for Kubernetes.
