# 0003. PostgreSQL under CloudNativePG, backed up to R2 by the Barman Cloud Plugin

- Status: Accepted
- Decided: 2026-11-27 (CloudNativePG, #651); 2026-11-28 (backups, #673–#680)

## Context

On the CX23, PostgreSQL was a Compose container on a Hetzner volume, backed up by a
nightly `pg_dump`, encrypted with age to a key only the maintainer holds, and uploaded to
Cloudflare R2 under a bucket lock. A day's data could be lost, and a restore took the
whole dump: 1.26 GB compressed, 9.2 GB restored, about 15 minutes.

On k3s (0001) the database needs an owner for its pod, its volume, its failover-free
restarts and its backups. The data is simulated, but the project treats it as if it were
not: a backup counts only if a restore of it has been run and compared.

## Decision

- **The CloudNativePG operator** runs the database: one instance, PostgreSQL 18.7, as a
  `Cluster` resource (`infra/k8s/database/`).
- **Backups go to R2 through the Barman Cloud Plugin**: WAL archived continuously
  (compressed with zstd), a base backup every Monday at 03:00 UTC, 14 days kept. Any point
  in those 14 days can be restored.
- **The base backup is uncompressed.** R2 rejects barman-cloud's compressed multipart
  uploads ("All non-trailing parts must have the same length"); uncompressed ones pass.
  Proven on the lab: zstd failed at 1 GB, uncompressed restored with identical checksums.
- **Nothing under `cnpg/` is locked.** barman-cloud rewrites `backup.info` during a base
  backup, and the plugin may write a WAL key twice after a lost reply; an R2 lock refuses
  both, and a refused WAL would stall archiving until the disk fills.
- **Proven by `restore-test-cnpg.sh`**: a named restore point on production, a second
  Cluster restored from R2 to it, row counts compared. First run, 2026-11-28: 9.2 GB and
  its WAL in 216 s, identical counts.
- **Alerted on**: Database Backup Missing (no base backup for 170 hours) and WAL Archiving
  Failing (Grafana, `docker/config/grafana/provisioning/alerting/rules.yml`).

## Alternatives considered

- **A hand-written StatefulSet with a dump CronJob** (not weighed at the time). No
  operator to learn, but every restore, upgrade and failover step would be ours to write
  and test.
- **The database outside the cluster**, on the host or a managed service (not weighed at
  the time). Simpler to back up, but splits the platform, and a managed PostgreSQL costs
  more than the server.
- **CloudNativePG's in-tree `barmanObjectStore`.** Deprecated in favour of the plugin and
  removed in CloudNativePG 1.32.
- **Another object store**, the fallback had uncompressed base backups failed too. R2 was
  already holding the Terraform state and the dumps, has no egress fees, and keeps the
  data in the EU.

## Consequences

- Point-in-time recovery replaces a once-a-day dump: the data at risk drops from a day to
  the last unarchived WAL segment.
- These backups are encrypted at rest by R2 only, not with the maintainer's age key, and
  are not immutable: the plugin's token can read and delete them. An age-encrypted logical
  dump under a bucket lock, as the CX23 had, covers that: the `db-backup` CronJob, added
  on 2026-11-30, the night of the cutover.
- An uncompressed base backup is about 9.2 GB a week on R2.
- A new Cluster refuses to archive into `cnpg/production/` while the old one's WAL is
  there: restoring production into itself means emptying the database inside the existing
  Cluster, not recreating it.
