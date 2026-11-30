# Cutover: beyondthearc.app from the CX23 to the CX33

Production moves from the CX23 (`bta-prod-compose`, Docker Compose) to the CX33
(`bta-prod-k3s`, k3s). The CX33 already runs everything, on `rehearsal.beyondthearc.app`:
the application, following `main` through Argo CD Image Updater; its database, archived
to R2 with a tested restore (`restore-test-cnpg.sh`); Grafana; and certificates for
`beyondthearc.app`, `www` and `grafana`. The cutover itself is a data copy and a DNS
change. Visitors see no outage: the CX23 serves them, read-only, until Cloudflare sends
them to the CX33. The data they see stays frozen for about 25 minutes (see Rehearsal).

What moves with the site: the data, as it is when the CX23's scheduler stops, and
`grafana.beyondthearc.app`. What does not: the CX23's Loki logs and Prometheus history.

## When

A weekday. Matches are generated on weekend afternoons (Paris time), so stopping the
scheduler loses nothing visitors would notice. Not within an hour of 04:00 Paris, the
CX23's nightly dump.

## Before the day

- [ ] The rehearsal below, run within the last week, with its timings.
- [ ] The cutover PR open, green and not merged: `app/production/kustomization.yaml`
      with `FRONTEND_URL=https://beyondthearc.app` and `SENTRY_ENVIRONMENT=production`,
      and Grafana's alert e-mail on (SMTP, its sealed Gmail app password, the address).
- [ ] A Cloudflare API token for Terraform with DNS edit on `beyondthearc.app`, created
      the day before, `cloudflare.env` backed up as `cloudflare.env.readonly`.
- [ ] `BTA_CLUSTER=production infra/k8s/k.sh kubectl -n bta get backups`: last weekly
      base backup `completed`; Grafana on the CX33 shows WAL archiving healthy.
- [ ] The CX33's application on `main`'s latest commit
      (`argocd app get app`), the same commit the CX23 runs.

## The day

Times are the rehearsal's (2026-11-28). The tunnel to the CX33 is up
(`infra/k8s/tunnel.sh up`) and `P="env BTA_CLUSTER=production infra/k8s/k.sh"`.

### 1. Freeze the CX23 (visitors: unchanged)

```bash
gh variable set DEPLOY_ENABLED --body false          # a merge no longer deploys to the CX23
ssh root@bta-prod-compose 'cd /opt/beyondthearc && docker compose --env-file .env \
  -f docker/docker-compose.yml -f docker/docker-compose.prod.yml stop scheduler'
```

From here the CX23's database no longer changes. Its counts, for step 3:

```bash
ssh root@bta-prod-compose 'docker exec -i docker-database-1 \
  sh -c "psql -U \$POSTGRES_USER -d \$POSTGRES_DB -x"' < infra/ansible/backup-counts.sql
```

### 2. Dump the CX23 (≈ 6 min)

```bash
ssh root@bta-prod-compose 'systemctl start bta-db-backup.service && \
  systemctl status --no-pager bta-db-backup.service | tail -3'
```

The service waits for the dump, encrypted and uploaded to R2's `daily/`, to finish: 348 s
and 1.26 GB for the 04:00 dump of 2026-11-28 (`bta_db_backup_last_duration_seconds` and
`_size_bytes` in `/var/lib/node_exporter/textfile_collector/`).

### 3. Copy into the CX33 (≈ 15 min)

Argo CD would undo a scaled-down scheduler, so automation is paused first: the root is
applied by `bootstrap.sh` alone, so a patch on it holds until `bootstrap.sh` runs again.

```bash
$P kubectl -n argocd patch application root --type merge -p '{"spec":{"syncPolicy":null}}'
$P kubectl -n argocd patch application app --type merge -p '{"spec":{"syncPolicy":{"automated":null}}}'
$P kubectl -n bta scale deploy/scheduler --replicas=0
```

The database is emptied inside the existing Cluster, not recreated: a new Cluster would
refuse to archive into `cnpg/production/`, which already holds this one's WAL.

```bash
$P kubectl -n bta exec -i database-1 -c postgres -- psql -U postgres -v ON_ERROR_STOP=1 \
  -c 'drop database btadb with (force)' -c 'create database btadb owner bta'
BTA_CLUSTER=production infra/k8s/restore.sh
```

`restore.sh` ends with the counts: they must equal step 1's.

### 4. Production settings, and the CX33 back in Argo CD's hands

Merge the cutover PR, then:

```bash
BTA_CLUSTER=production infra/k8s/k.sh ./bootstrap.sh   # root, then app, automated again
```

Argo CD applies the PR, rolls the backend with its new environment and brings the
scheduler back, within 20 s in the rehearsal. `bootstrap.sh` runs through `k.sh`, like
every cluster command here: run bare, it finds no `kubectl` and leaves Argo CD paused.

Argo CD reads the repository every few minutes, so right after the merge it can still
sync the commit before it: `root` and `app` report `Synced` at that older revision, and
the backend keeps the rehearsal's `FRONTEND_URL`. Make it read the repository now, then
check the revision and the environment:

```bash
for a in root app observability; do
  $P kubectl -n argocd annotate application $a argocd.argoproj.io/refresh=hard --overwrite
done
$P kubectl -n argocd get application root app -o jsonpath='{range .items[*]}{.metadata.name} {.status.sync.revision}{"\n"}{end}'
$P kubectl -n bta exec deploy/backend -- printenv FRONTEND_URL SENTRY_ENVIRONMENT
```

A few minutes later the merge's own images reach `main`, and Image Updater rolls the
backend, frontend and scheduler a second time.

A base backup now, so that a restore starts after the copy rather than replaying it from
the WAL:

```bash
$P kubectl -n bta create -f - <<'EOF'
apiVersion: postgresql.cnpg.io/v1
kind: Backup
metadata:
  generateName: cutover-
spec:
  cluster:
    name: database
  method: plugin
  pluginConfiguration:
    name: barman-cloud.cloudnative-pg.io
EOF
```

### 5. DNS (visitors: from here on, the CX33)

In `~/.config/bta-terraform/cloudflare.vars.env`, `TF_VAR_origin_ipv4` takes the value of
`TF_VAR_rehearsal_origin_ipv4`. Then, with the write token in `cloudflare.env`:

```bash
infra/terraform/tf.sh cloudflare plan    # 3 records change: apex, www, grafana; nothing else
infra/terraform/tf.sh cloudflare apply
```

The records are proxied: Cloudflare sends new requests to the CX33 within seconds. Put
`cloudflare.env.readonly` back and revoke the token.

### 6. Checks

- [ ] `https://beyondthearc.app/en`, `https://www.beyondthearc.app/en`,
      `https://beyondthearc.app/api/health`: 200. A request with a recognisable User-Agent
      shows up in Traefik's log on the CX33:
      `$P kubectl -n kube-system logs deploy/traefik --since=1m | grep <UA>`.
- [ ] `https://grafana.beyondthearc.app`: Access, then the CX33's Grafana; every alert
      rule Normal.
- [ ] Sentry: the backend's events under `production`, release = the deployed commit.
- [ ] The cutover Backup `completed`; `cnpg_pg_stat_archiver_last_archived_time` moving.
- [ ] The scheduler's log on the CX33 is generating; a new match appears on the site.

### 7. The CX23 stays as a rollback, idle

```bash
ssh root@bta-prod-compose 'systemctl disable --now bta-db-backup.timer && \
  cd /opt/beyondthearc && docker compose --env-file .env \
  -f docker/docker-compose.yml -f docker/docker-compose.prod.yml stop grafana'
```

The nightly dump stops (it would put the frozen CX23 into `daily/`, where `restore.sh`
takes the latest), and so does its Grafana (its alerts would fire on the frozen stack
and e-mail). Postgres, the backend and the frontend keep running, unreachable from the
DNS, for the rollback.

## Rollback

Until the CX23 is rebuilt (phase 7, about two weeks):

1. `TF_VAR_origin_ipv4` back to the CX23's address, `tf.sh cloudflare apply`.
2. On the CX23: `docker compose … start scheduler grafana`,
   `systemctl enable --now bta-db-backup.timer`; `gh variable set DEPLOY_ENABLED --body true`.
3. On the CX33: the cutover PR reverted, or the scheduler scaled to 0 as in step 3.

The CX23 resumes from its frozen data: whatever the CX33 generated in between is lost,
unless it is copied back the same way (a dump of the CX33, restored on the CX23). The
data is simulated, so losing a few hours of matches is acceptable.

## After

- [ ] `rehearsal.beyondthearc.app`: its DNS record (Terraform), its Ingress rule and
      certificate, and the `rehearsal` Sentry environment's alerts.
- [ ] The CI's `deploy` job to the CX23, and `docker/deploy.sh`: removed, once the CX23
      is no longer a rollback.
- [ ] A nightly logical dump from the CX33, age-encrypted like the CX23's: CloudNativePG's
      backups in `cnpg/` are not encrypted by this repository and have no bucket lock.
- [ ] Phase 7: the CX23's volume deleted after two weeks; the CX23 rebuilt as staging.

## Rehearsal

Steps 3 and 4 on the CX33, against the latest nightly dump instead of a fresh one, on a
day the scheduler is idle. Nothing reaches visitors: the CX33 only serves
`rehearsal.beyondthearc.app`. Measured on 2026-11-28:

| Step | Time |
|---|---|
| Pause Argo CD, stop the scheduler | 4 s |
| Drop and recreate `btadb` | 2 s |
| `restore.sh`: the 04:00 dump, 9.2 GB restored (809 s), `ANALYZE` (6 s) | 831 s |
| `bootstrap.sh`, Argo CD back, scheduler generating | 17 s |
| Base backup after the copy (`cutover-xj8md`) | 217 s |

The scheduler stayed at zero replicas while Argo CD was paused, and the counts after the
restore were the dump's (525,384 matches, 79,477,001 events). WAL archiving kept up
through the restore (`ContinuousArchiving` true, no new failure): emptying the database
inside the Cluster leaves its archive alone, where a recreated Cluster would have found
`cnpg/production/` taken. One mistake made and caught: `bootstrap.sh` run without `k.sh`
failed on its first `kubectl` and left Argo CD paused, harmlessly; step 4 now says so.

With the CX23's dump (348 s), the data visitors see stays frozen for about 25 minutes:
from step 1 to step 5, the dump, the copy, and the minute steps 4 and 5 take. The base
backup in step 4 does not hold up the DNS change: it can run during step 5.

## The cutover, 2026-11-30

Run on Monday 2026-11-30 from 17:30 Paris, by the steps above:

| Step | Time (Paris) |
|---|---|
| 1. Deploy job off, CX23 scheduler stopped | 17:30–17:31 |
| 2. CX23 dump (`daily/btadb-2026-11-30T163221Z`) | about 9 min, to 17:40 |
| 3. Argo CD paused, `btadb` emptied, `restore.sh` (907 s restored) | 17:41–17:57 |
| 4. Cutover PR merged, `bootstrap.sh`, hard refresh | 17:57–17:59 |
| 5. DNS: apex, `www` and `grafana` to the CX33 | 18:00:16 |
| Base backup `cutover-sql5k` (during step 5) | 17:59–18:07 |

The counts after the restore equalled the CX23's at step 1 (525,384 matches, 88,281,472
events). The site stayed up throughout; the data stayed frozen for 29 minutes, from 17:31
to 18:00. The one deviation was Argo CD still on the pre-merge commit after
`bootstrap.sh`, which step 4 now covers. Image Updater then rolled the merge's images at
18:01–18:03.
