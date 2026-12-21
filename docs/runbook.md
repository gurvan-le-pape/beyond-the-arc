# Alert runbook

What to do when one of Grafana's alerts arrives. Each rule in `docker/config/grafana/provisioning/alerting/rules.yml` links to its section here through a `runbook_url` annotation, which the alert email shows as a *View runbook* button. What each rule measures, and why its threshold is what it is, is in `docs/observability.md` (*Alerting*); this page is only the response.

## Getting in

Every command below runs from the repository root, on the maintainer's machine, against production through the SSH tunnel (`infra/k8s/README.md`, *Production*):

```bash
infra/k8s/tunnel.sh up
k() { BTA_CLUSTER=production infra/k8s/k.sh kubectl "$@"; }
k get pods -A | grep -v Running        # anything not running, in every namespace
```

Logs are in Grafana, *Explore*, Loki, at `https://grafana.beyondthearc.app` (behind Cloudflare Access): `{service="backend"}`, `{service="frontend"}`, `{service="scheduler"}`. Stack traces of backend and frontend errors are in Sentry. If Grafana itself is down, `k -n bta logs deploy/<name>` reads the same logs.

When the tunnel or SSH does not answer, the host is the problem: see the Hetzner console (`docs/infrastructure.md`, *SSH*).

## Service Down

Prometheus cannot scrape the backend's `/metrics`. Either the backend is down, or Prometheus is.

1. `k -n bta get pods -l app.kubernetes.io/name=backend` — is the pod running and ready?
2. Not running: `k -n bta describe pod -l app.kubernetes.io/name=backend` for the reason (image pull, OOM, crash), then `k -n bta logs deploy/backend --previous`.
3. Running and ready: `k -n monitoring get pods` — a Prometheus that is down fires this rule too, with no series at all.

The site may still answer from the frontend's cache while the backend is down; *Endpoint Unreachable* fires alongside when it does not.

## Backend 5xx Rate

The backend has been serving 5xx responses steadily, about three in five minutes or more.

1. Sentry, backend project: the newest issues name the route and the stack trace.
2. Loki: `{service="backend"} | json | level="error"` for the error lines, with the request id in `req_id`.
3. A database error in every line points at PostgreSQL: see *Endpoint Unreachable* for `database-rw`, and `k -n bta get cluster database`.
4. A new error right after a deploy: compare with the Application's previous image, and revert the commit on `main` if needed (`docs/ci-cd.md`).

## High Latency

The backend's 95th percentile has been over two seconds for five minutes.

1. Grafana, the *Backend Overview* dashboard: since when, and whether the request rate rose with it.
2. Host CPU and memory on the same dashboard: a saturated host slows everything (see *CPU Saturated*).
3. `pg_stat_statements`, for the queries that cost most: `k -n bta exec database-1 -- psql -U postgres -d btadb -c "SELECT calls, round(mean_exec_time) AS ms, left(query, 80) FROM pg_stat_statements ORDER BY total_exec_time DESC LIMIT 10;"`.
4. On a Saturday afternoon, check whether a scheduler slot is running: it shares the node's CPU with the backend.

## Memory Pressure

The backend's resident memory has been over 400 MB for ten minutes. Its container limit is 512 Mi: past that it is OOM-killed and restarted, and *Container OOM Killed* follows.

1. Grafana, the *Backend Overview* dashboard: a steady climb is a leak, a jump is one heavy request.
2. A jump: Loki around that time, for the slowest requests (`{service="backend"} | json | responseTime > 2000`).
3. A climb: note the version, restart the pod to buy time (`k -n bta rollout restart deploy/backend`), and look for what holds memory (the in-process cache is the first suspect, `docs/api.md`).

## Disk Full

The node's root filesystem is over 85% used. PostgreSQL is on the same disk, and a full disk stops it.

1. `ssh ansible@bta-prod-k3s df -h /` to confirm, then `sudo du -xh --max-depth=2 /var/lib/rancher | sort -h | tail` for what grew.
2. Container images: the kubelet removes unused ones above 70% (`infra/ansible/roles/k3s/defaults/main.yml`); `sudo k3s crictl rmi --prune` frees them now.
3. Loki, Prometheus and PostgreSQL: their volumes are under `/var/lib/rancher/k3s/storage/`. Loki keeps 31 days, Prometheus 15.
4. PostgreSQL's WAL growing without end means archiving is failing: see *WAL Archiving Failing*.

## CPU Saturated

The host's CPUs have been more than 80% busy for 30 minutes.

1. `k top pods -A --sort-by=cpu` for who uses it.
2. The frontend or backend: a crawler or a scraper is the usual cause. Traefik's logs in Loki, `{service="traefik"}`, by user agent; block or challenge it in Cloudflare's dashboard, then copy the rule to `infra/terraform/cloudflare/waf.tf`, or the next apply removes it.
3. The scheduler during a slot is expected for minutes, not for half an hour: see *Matches Overdue*.

## Endpoint Unreachable

A blackbox probe failed: the frontend's page, the backend's `/api/health`, or PostgreSQL's port, all from inside the cluster. The summary names the target.

1. `frontend.bta.svc`: `k -n bta get pods -l app.kubernetes.io/name=frontend`, then its logs.
2. `backend.bta.svc:4000/api/health`: the health route checks the database, the heap (300 MB) and the disk (90%). `k -n bta exec deploy/backend -- wget -qO- localhost:4000/api/health` says which one failed.
3. `database-rw.bta.svc:5432`: `k -n bta get cluster database` and `k -n bta logs database-1`.

## Database Backup Missing

A backup has not reached R2 in time: the nightly dump (26 hours), or CloudNativePG's weekly base backup (170 hours). The summary names which.

1. The nightly dump: `k -n bta get jobs | grep db-backup`, then `k -n bta logs job/<name>` for the failed one. R2 credentials and the age key are the usual suspects.
2. The weekly base backup: `k -n bta get backups` and `k -n bta describe backup <name>`.
3. Rerun the dump by hand once fixed: `k -n bta create job --from=cronjob/db-backup db-backup-manual`.

## WAL Archiving Failing

PostgreSQL could not send its last WAL segment to R2. The WAL then accumulates on the local disk, and point-in-time recovery stops at the last archived segment.

1. `k -n bta logs database-1 | grep -i archive` for the error.
2. An R2 credential or bucket error: check the `r2-cnpg` secret against the bucket's token, and reseal it if the token changed.
3. Watch the disk meanwhile (*Disk Full*).

## Pod Restarting

A container restarted more than three times in an hour. The summary names it.

1. `k -n <namespace> describe pod <pod>`: the last state's reason and exit code.
2. `k -n <namespace> logs <pod> -c <container> --previous`: what it printed before dying.
3. An OOM kill fires *Container OOM Killed* too; a failing liveness probe shows in the events.

## Container OOM Killed

A container exceeded its memory limit and was killed. The summary names it.

1. Its memory before the kill, in Grafana's *Containers* dashboard (*Memory as % of limit*): a steady climb, or one spike.
2. The limit is in its manifest under `infra/k8s/`. Raise it only once the cause is known: the node has 8 GB for everything.

## Workload Unavailable

A Deployment, StatefulSet or DaemonSet has been missing a ready pod for ten minutes. This includes a rollout whose new pod never becomes ready while the old one keeps serving.

1. `k -n <namespace> get pods` and `k -n <namespace> describe pod <pod>`: image pull, scheduling, or a readiness probe that fails.
2. A new image: compare with the previous one, and revert on `main` if it is the cause.

## Matches Overdue

Matches that started over an hour ago have no result: the scheduler is not producing them.

1. `k -n bta get pods -l app.kubernetes.io/name=scheduler` and `k -n bta logs deploy/scheduler --tail=100`. A log that stopped means a hung process.
2. A hung or crashed scheduler: `k -n bta rollout restart deploy/scheduler`. On start it resets matches stuck in `generating`, and the next poll claims them.
3. A slot still running: a big Saturday slot that takes longer than an hour. Let it finish, and raise the threshold if this is the new normal.

## Matches Failed

The scheduler gave up on at least one match. Nothing retries it; the alert stays until it is dealt with.

1. Loki: `{service="scheduler"} |= "generation failed"` (batch mode) or `|= "write failed"` (the live engine) for the match id and its traceback.
2. Fix the cause: a failed match usually points at the data, not at the database (`docs/data-pipeline.md`).
3. Then hand it back to the scheduler (`k -n bta exec -it database-1 -- psql -U postgres -d btadb`). The live engine may have written some of its events before it failed, and a match is played from its first event, so delete them in the same transaction: `BEGIN; DELETE FROM match_events WHERE match_id = <id>; UPDATE matches SET status = 'scheduled' WHERE id = <id> AND status = 'failed'; COMMIT;`. The next poll or tick plays it, from the start: within three hours of its kickoff it tips off now, after that it is played whole.

## Engine Lagging

The live engine's last tick is over 30 seconds behind now: live matches have stopped moving on the site. Only in `ENGINE_MODE=live`.

1. `k -n bta logs deploy/scheduler --tail=100`. The engine logs a summary every minute; a log that stopped means a hung process, and `Another engine holds the lock` means a second engine took it (an engine started by hand, or a pod that lingered).
2. Ticks running but slow: the summary's `tick took` and the `engine_tick_duration_seconds` histogram. A slot bigger than the 4,600 matches the engine was load-tested with, or a database under other load.
3. A hung engine: `k -n bta rollout restart deploy/scheduler`. On start it rebuilds every live match from its events and pauses it for the time it was down; nothing is lost but play time.

## Match Silent

At least one live match has had no event for 20 minutes, longer than half-time, while the engine ticks: the match is stuck, and will not end on its own.

1. Find it: `SELECT m.id, max(e.occurred_at) FROM matches m JOIN match_events e ON e.match_id = m.id WHERE m.status = 'live' GROUP BY m.id ORDER BY 2 LIMIT 5;`.
2. A side with nobody on court plays on with no events (`LiveMatch._play_tick`): check the teams' rosters.
3. Restarting the engine rebuilds the match and does not unstick it. Mark it `failed` (`UPDATE matches SET status = 'failed' WHERE id = <id> AND status = 'live';`), restart the engine so it lets go of it, then see *Matches Failed*.

## Matches Stuck Live

At least one match is still `live` five hours after its kickoff, longer than any match lasts even when it tipped off three hours late. Counted in the database, so it fires whether or not the engine runs.

1. Is the engine running and ticking? See *Engine Lagging*.
2. A scheduler switched back to `ENGINE_MODE=batch` leaves live matches where they were: batch mode does not play them. Switch back to `live`, or treat each as in *Matches Failed*.
3. A running engine that holds the match: see *Match Silent*.

## Deployment Stuck

An Argo CD Application has not been both in sync and healthy for 15 minutes. The old version usually keeps serving, so the site is up: only this alert sees it.

1. `k -n argocd get applications` for which one, then `k -n argocd describe application <name>` for the sync error.
2. The `app` Application with a failed migration: `k -n bta logs job/migrate`. Fix the migration in a new commit; never edit an applied one (`docs/data-model.md`).
3. An image that does not start: see *Workload Unavailable*.
