# Observability

> How Beyond The Arc is monitored in production: structured logging, error tracking, metrics, log aggregation, dashboards, and alerting.

---

## Overview

The observability stack, one row per concern:

| Concern         | Tool               | Scope                               |
| --------------- | ------------------ | ----------------------------------- |
| Structured logs | Pino + nestjs-pino | Backend only                        |
| Error tracking  | Sentry             | Frontend and backend, independently |
| Metrics         | Prometheus         | Backend + host (node-exporter) + containers (cAdvisor) |
| Log aggregation | Loki + Alloy (k3s), Promtail (Compose) | All containers |
| Dashboards      | Grafana            | Metrics and logs unified            |
| Alerting        | Grafana Alerting   | Email via Gmail SMTP                |

### Where it runs

Production is single-node k3s (`docs/infrastructure.md`): Prometheus comes from kube-prometheus-stack, and Grafana, Loki, Alloy and the blackbox exporter are the `observability` Application, all in the `monitoring` namespace (`infra/k8s/observability/`). Locally, the same tools run as Compose services. Staging runs none of them. Both read the same files under `docker/config/` (Grafana's provisioning, the alert rules, the dashboards, Loki's configuration and the blackbox modules), so a rule or a dashboard is changed once. Where the two differ:

| | k3s (production) | Compose (local) |
| --- | --- | --- |
| Log shipping | Alloy reads every pod's logs through the Kubernetes API | Promtail tails containers through the Docker socket |
| `service` label | the pod's `app.kubernetes.io/name` | the Compose service |
| `container` label | the container's name in its pod (`backend`) | Docker's name (`/docker-backend-1`) |
| Backend scrape | a ServiceMonitor, job `backend` | `prometheus.yml`, job `backend` |
| Per-container metrics | the kubelet's cAdvisor and kube-state-metrics; the *Containers* dashboard is `infra/k8s/observability/base/dashboards/containers.json` | the `cadvisor` service |
| Probes | `Probe` resources: `frontend.bta.svc:3000/`, `backend.bta.svc:4000/api/health`, and the database over TCP | `prometheus.yml`'s `blackbox-*` jobs |
| A changed rule or datasource | the ConfigMap's name carries a hash of its contents, so Argo CD's sync restarts Grafana | Grafana restarts only when restarted |
| Alert e-mail | sent through Gmail (the lab sends none) | off: alerts only show in Grafana |
| Secrets (SMTP, Sentry DSN) | SealedSecrets in the overlays | the host's `.env`, with no SMTP |
| Health checks | the pods' startup, readiness and liveness probes; Kubernetes restarts a pod whose liveness fails | a Compose `healthcheck`, which restarts nothing |

The sections below describe the Compose stack where a mechanism is Compose's own: Promtail, cAdvisor's flags, the `healthcheck`s.

OpenTelemetry and distributed tracing are intentionally excluded — the single-node architecture does not produce cross-service traces worth collecting, and the added complexity is not justified at this scale.

---

## Structured logging — Pino

The NestJS backend uses [Pino](https://github.com/pinojs/pino) via `nestjs-pino` for structured JSON logging. All `console.log` calls are replaced with the injected Pino logger.

### Configuration

`LoggerModule` is registered globally in `AppModule`:

- **Level**: `debug` in development, `info` in production
- **Transport**: `pino-pretty` in development (colourised, human-readable); raw JSON to stdout in production
- **Header allowlist**: a custom `req` serializer (`serializeRequestLog`, `common/utils`) emits `id`, `method`, `url` and **only** the headers named in `LOGGED_REQUEST_HEADERS` — `host`, `user-agent`, `content-type`, `accept`. pino-http's default serializer emits the whole header block plus `remoteAddress`/`remotePort`; behind Cloudflare and a reverse proxy that put the visitor's IP (`cf-connecting-ip`, `x-forwarded-for`, `x-real-ip`) on every line for the full 31-day retention, contradicting the `sendDefaultPii: false` policy written three files away in `instrument.ts`. It is an allowlist rather than an extension of pino's `redact` paths because a redact list allows everything except what it names, so it cannot cover a header a future proxy adds; an allowlist fails closed. `authorization` and `cookie` are simply not in it, so neither needs a redact path of its own. The exception filter logs no `ip` for the same reason — Express has no `trust proxy` setting, so `request.ip` only ever held the proxy's address. The URL keeps its query string: search terms stay in the logs deliberately, since the dataset is public and, with the IP gone, a search term is attached to nobody
- **Request ID**: each request is assigned a fresh UUID by `mintRequestId` (`common/utils`), wired into `genReqId`; an inbound `x-request-id` is ignored, since nothing in front of the backend sets one. `nestjs-pino` binds it to that request's logger, so it appears as **`req.id`** on every line emitted during the request — pinoHttp's own completion line and anything the application or the exception filter logs. There is one name for it, so one query reconstructs the request: `{service="backend"} | json | req_id="…"` (Loki's `| json` flattens `req.id` to `req_id`)
- **The same id is returned to the caller** as the `x-request-id` response header, on every response — success, 404, validation 400, the unmatched-route 404, and `/metrics`. It hangs off `genReqId` rather than an interceptor for two reasons: that is where the id is derived, so nothing else has to agree about what it is; and an interceptor is bound to a route handler, so it never runs for a request matching no route (measured: `/api/no-such-thing` gets a 404 the global `HttpMetricsInterceptor` records no metric for) and `TransformInterceptor` in particular skips `/metrics` and never reaches its `map` when the handler throws. The one path with no header is `/api/docs`: `swagger-ui-express` is mounted straight onto the Express instance before Nest's global middleware, so those requests are not logged either and there is no id to hand out.
- **CORS**: `main.ts` lists the header in `exposedHeaders`. That is inert in production, where Traefik serves the app and the API under one origin, and exists so the header is readable in dev — the one genuinely cross-origin configuration

HTTP request logging (method, path, status, duration) is handled automatically by `pinoHttp`. Error logging is handled by the global exception filter. Application code only injects the logger when it needs to record a business-level event — a user action, an external call, a state change.

### Log format

In production, every log line is a JSON object on stdout. The container runtime captures it and Alloy ships it to Loki (Promtail under Compose).

**Loki indexes labels, not fields.** The only labels on these streams are `container`, `service` and `service_name` — the first two set by the shipper's relabelling, `service_name` derived by Loki; on k3s, `namespace` and `pod` too; every other field is read at query time by parsing the line, e.g. `{service="backend"} | json | res_statusCode=500` (`| json` flattens nested keys with `_`). That is a filter over the matched streams, not an index lookup, so narrow by label first.

The one field Loki does interpret on its own is the level: it derives `detected_level` from a level *string*, which is why the logger emits `"level": "warn"` rather than pino's numeric `40`. With the numeric default every line arrived as `detected_level="unknown"` and the log panel rendered them uncoloured.

A real line, whole. `req` keeps an allowlist of four headers (above) and `res` keeps the status only (`serializeResponseLog`): pino-http's default response serializer adds every response header — `vary`, the CORS header, `x-request-id` a second time, `content-type`, `content-length`, `etag` — about half the line, none of which answers a question asked of these logs:

```json
{
  "level": "info",
  "time": 1786303522618,
  "pid": 1,
  "hostname": "c0ba1eb632be",
  "req": {
    "id": "1871d672-be27-49e0-b392-544ee6da7cda",
    "method": "GET",
    "url": "/api/matches/661",
    "headers": {
      "host": "backend:4000",
      "user-agent": "Mozilla/5.0 …",
      "accept": "application/json"
    }
  },
  "res": { "statusCode": 200 },
  "responseTime": 12,
  "msg": "request completed"
}
```

`query` and `params` are gone from that object: both were a second copy of what `url` already carries.

There is no `traceId` and no `userId`: the correlation id is `req.id` and the API has no authenticated users.

**One line per request, failed or not.** That completion line is the only line a request produces. The exception filters write none of their own: they attach what only they know to the response (`attachFailureLog` in `common/utils/request-log.util.ts`), and pino-http's `customProps` puts it on the completion line. `customLogLevel` sets the level from the status — `info` below 400, `warn` for a 4xx, `error` for a 5xx — so a failed request is still found by level. What a failure adds:

| Failure | Added to the line |
|---|---|
| 4xx (`AllExceptionsFilter`) | `message` — the exception's message, e.g. `"Player with ID 999999999 not found"` or the validation errors |
| 5xx (`AllExceptionsFilter`) | `message`, `err` — the real exception, with its type and stack — and `programmerError: true` when it is a bug (below); `msg` is `"request errored"` |
| failed health poll (`HealthCheckExceptionFilter`) | `health` — the Terminus result naming the failing indicator; `err` is pino-http's own `failed with status code 503` |

A filter that logged a line of its own would record every failure twice, and counting `error` lines would count each 5xx twice — the more so because pino-http, finding no `res.err`, logs an error it invents (`failed with status code 500`) in place of the real one. Terminus's own `Health Check has failed!` line is switched off (`TerminusModule.forRoot({ logger: false })`) for the same reason.

**Joining a frontend failure to the backend line that caused it.** A server-side fetch failure is logged once, by `handleServerError` (`apps/frontend/shared/utils`), and that line carries the backend's id — `[Server fetch failed x-request-id=…]`. The id goes in the message rather than only on the error object because the frontend logger writes it with `console.error`: an own property of the error prints in the block `util.inspect` writes after the stack, which the log shipper (Alloy, or Promtail under Compose) ships as its own unattached line. So the pair is:

```
{service="frontend"} |= "<id>"
{service="backend"} | json | req_id="<id>"
```

The id is absent when the request never reached the backend — a network error or a timeout has no response, and therefore no header.

### Separating bugs from operational failures

Two very different 5xx failures produce otherwise identical log lines. A `TypeError` reading a property of `undefined` is a bug in application code; a Prisma connection timeout is the database being slow. Both are logged at `error`, both carry `msg: "request errored"` — a constant, so lines group — and both carry a 5xx `res.statusCode`. Nothing in the line distinguishes them except the serialized `err`.

So the filter adds one field to the first kind:

```
{service="backend"} | json | programmerError="true"
```

The set it marks is deliberately conservative — `TypeError`, `RangeError`, `ReferenceError`, in `PROGRAMMER_ERROR_TYPES`. Application-level error classes are operational and are not in it.

**This is a query-time filter, not an alert.** No alert rule routes on it: every rule in `provisioning/alerting/rules.yml` queries Prometheus, and none queries Loki. It is also **not a Loki label** — neither Alloy nor Promtail runs a pipeline stage, so nothing promotes it. It does not need to be one, and this is the general point made under "Log format" above: `| json` parses the line and filters on any field it finds, label or not. Labels select streams; fields filter within them.

Verified against a Loki instance rather than assumed. Three lines pushed to one `{service="backend"}` stream — a `TypeError` line carrying the flag, a Prisma-timeout 5xx without it, and a 404 — then queried:

| query | entries |
|---|---|
| `{service="backend"}` (control) | 3 |
| `{service="backend"} \| json \| programmerError="true"` | 1 — the `TypeError` |
| `{service="backend"} \| json \| programmerError!="true"` | 2 — the other two |

`/loki/api/v1/labels` over the same window returned `service` and `service_name` only, confirming the filter resolved with no label backing it.

---

## Error tracking — Sentry

Sentry captures unhandled exceptions with full stack traces, request context, and breadcrumbs. The frontend and backend use separate Sentry projects to keep alerts and ownership distinct.

### Backend

The backend uses `@sentry/nestjs`. `instrument.ts` is imported as the very first line of `main.ts`, before any other module, so Sentry is initialised before the NestJS application bootstraps. There is no profiling integration — `@sentry/profiling-node` is not a dependency.

Unhandled exceptions reach Sentry through the project's own `common/filters/all-exceptions.filter.ts`, registered as `APP_FILTER` in `AppModule`. There is no `SentryGlobalFilter`. That filter owns the response envelope and the Sentry hand-off together, which is what keeps "no internal detail in the body" enforced in one place — see [`api.md`](./api.md).

Tracing is off: no runtime sets `tracesSampleRate`. That is the same decision recorded at the top of this document, not an oversight.

`instrument.ts` reads three variables from the environment:

| variable         | supplied by                                          | effect                                              |
| ---------------- | ---------------------------------------------------- | --------------------------------------------------- |
| `SENTRY_DSN`     | a SealedSecret in the production overlay (k3s); `.env` (Compose) | where events go; unset disables Sentry entirely |
| `NODE_ENV`       | the image (`production`) or the dev Compose overlay; `SENTRY_ENVIRONMENT` on k3s | becomes Sentry's `environment` tag |
| `SENTRY_RELEASE` | the image's commit SHA, set at build (`docker/backend/Dockerfile`) | names the build an event came from |

**`environment` is set explicitly because `@sentry/core` defaults it to the literal string `production`.** Left unset it does not mean "untagged": the dev Compose overlay inherits `SENTRY_DSN` from the base service definition, so every local error was filed into the production project indistinguishably from a real one.

Backend source maps are emitted by `tsconfig.build.json` and ship next to `dist/*.js` in the runtime image rather than being uploaded, so no build-time Sentry token is needed. The prod stage runs `node --enable-source-maps`; **without that flag Node does not apply source maps to `Error.stack` and the `.map` files are inert**, which is the difference between a frame reading `dist/…/parse-entity-id.pipe.js:31` and `common/…/parse-entity-id.pipe.ts:30`.

### Frontend

The frontend uses `@sentry/nextjs` in its v10 multi-runtime layout: `instrumentation.ts` initialises the Node and edge runtimes in its `register()`, `instrumentation-client.ts` the browser, and both spread the options they share from `sentry.options.ts` (the DSN, a public literal, plus logs on and no default PII), adding only their own `environment`. There is deliberately **no `sentry.client.config.ts`** — that is the pre-v10 location and v10 does not read it. A `global-error.tsx` component wraps the root layout as an error boundary, capturing React rendering errors that would otherwise be swallowed before reaching Next.js's error handling.

Failures that the app catches itself reach Sentry through `logger.error` (`shared/utils/logger.ts`), which writes the console line and captures the exception. In the browser that is the only route: every failed query is reported once, after its retries, by the `QueryCache` subscriber in `QueryProvider`. An `ApiError` carries the backend's `x-request-id`, which becomes the event's `request_id` tag — the same id as `req_id` in the backend's Loki lines. Paths that capture as well, like `withServerErrorState`, do not double-report: Sentry marks an exception object once sent and skips it after.

The frontend DSN is a literal in each of the three init files. A DSN identifies a project and is not a credential; anything in a browser bundle is public by construction. Source maps are handled by `withSentryConfig`'s build plugin, which injects debug IDs, so the frontend needs no `release` of its own. `environment` is set from `NODE_ENV` in all three, for the same reason as the backend.

---

## Metrics — Prometheus

Prometheus scrapes every 15 seconds and retains data for 15 days (`--storage.tsdb.retention.time=15d`). It scrapes the backend, `node-exporter` for host-level metrics, `cadvisor` for per-container metrics, and itself, and it probes the frontend, the backend's health route and Postgres through `blackbox-exporter`.

### Backend metrics

The backend exposes metrics at `GET /metrics` using `@willsoto/nestjs-prometheus` with `prom-client`. Default metrics are enabled — these cover Node.js process memory, CPU usage, event loop lag, and active handles. One custom metric, the `http_request_duration_seconds` histogram, is registered in `AppModule` and populated by `HttpMetricsInterceptor`: it gives latency by method, route and status code, and its `_count` series gives request and error rates.

The route sits outside the `/api` global prefix and is not routed by Traefik, so it is reachable from inside the cluster or the Docker network only — externally `/metrics` falls through to the frontend's locale routing (307) and `/api/metrics` is a 404. That is required, not incidental: a public metrics endpoint on an app with no authentication is a free description of its internals.

### Host metrics — node-exporter

`node-exporter` runs as a sidecar service and exposes CPU, memory, disk, and network metrics from the host. It mounts `/proc`, `/sys`, and the root filesystem read-only. It has no exposed port — Prometheus reaches it internally by service name.

### Container metrics — cAdvisor

`cadvisor` exposes CPU and memory **per container**, which nothing else measures: `node-exporter` sees the host as a whole and the backend reports only its own process. It is what container limits are sized from — the *Max* of each service's working set over several days, not a one-off `docker stats` — and its `container_oom_events_total` is the only record of a process killed for exceeding its limit.

Every series carries the Compose service as `container_label_com_docker_compose_service` (`backend`, `database`, …); filter on it rather than on `name`, which changes when Compose recreates a container. Containers without that label — the cAdvisor root cgroup `id="/"`, anything started outside Compose — carry it empty, and every panel excludes them with `!=""`.

Its defaults are trimmed for a two-core host: housekeeping every 15 s instead of every second, Docker containers only, one container label kept instead of all of them, and every metric group but CPU, memory and OOM events switched off (`--disable_metrics` in `docker-compose.yml`). Measured locally with exactly those flags: ~19 MB of memory and ~280 series in total. It runs unprivileged — `/dev/kmsg` is passed as a device for the OOM events — under a 128 MB / 0.25 CPU limit, and mounts only `/sys` (the cgroups) and `/var/run` (the Docker socket, for names and labels; Promtail binds the socket itself): a read-only bind does not make a socket read-only. It does **not** mount the host root or `/var/lib/docker`, which cAdvisor's own examples do: it runs as root, so those would expose the mode-`600` `.env` and the database files, and with the disk metrics off they add nothing — checked locally, the container series are identical with and without them. It logs `Failed to get system UUID: open /etc/machine-id` at startup; that only fills the `machine_id` label nothing here reads.

### Prometheus config

`docker/config/prometheus.yml` defines seven scrape jobs, all on the global 15-second interval:

| job             | target                                              | notes                                         |
| --------------- | --------------------------------------------------- | --------------------------------------------- |
| `backend`       | `backend:4000/metrics`                              | Node.js metrics and the request histogram      |
| `scheduler`     | `scheduler:9100/metrics`                            | the live engine's metrics, in `ENGINE_MODE=live` |
| `node`          | `node-exporter:9100`                                | host CPU, memory, disk, network                |
| `cadvisor`      | `cadvisor:8080`                                     | per-container CPU, memory, OOM kills           |
| `prometheus`    | `localhost:9090`                                    | Prometheus scraping itself                     |
| `blackbox-http` | `frontend:3000/`, `backend:4000/api/health`         | availability probes, via `blackbox-exporter`   |
| `blackbox-tcp`  | `database:5432`                                     | TCP handshake only — Postgres speaks no HTTP   |

**The host job is named `node`, not `node-exporter`.** That is the `job` label value, so it is what a query or an alert expression has to match — `up{job="node"}`, not `up{job="node-exporter"}`.

### Availability probing — blackbox-exporter

The `backend`, `scheduler`, `node`, `cadvisor` and `prometheus` jobs above only cover services that expose metrics. Under Compose the frontend and the database expose none, so `up` says nothing about them: if the frontend container dies, the site is down and every other metric stays green.

`blackbox-exporter` closes that by asking the only question available for an uninstrumented service — does a request to it succeed. Prometheus passes the target as a query parameter (`/probe?target=…&module=…`) and rewrites `__address__` to the exporter, which is what the `relabel_configs` in each blackbox job are doing; without them Prometheus would try to scrape the probed service directly.

**Two details are load-bearing rather than defaults left alone:**

- **`follow_redirects: true`.** The frontend's `/` answers **307** to `/en` — the next-intl locale middleware — so a probe that does not follow scores a perfectly healthy frontend as down. Measured with it off: `probe_success 0`, `probe_http_status_code 307`. Following it also makes the probe measure what a visitor gets, a rendered page rather than a middleware hop.
- **The backend is probed at `/api/health`, not `/metrics`.** That exercises the database ping, heap and disk indicators; `/metrics` exercises none of them.

**Cost**: the probes add a few dozen series, a small share of the head (`count({job=~"blackbox.*"})` against `prometheus_tsdb_head_series`). Prometheus's own RSS is dominated by the Go runtime and query workload at this scale, not by series count.

**Verified by killing the thing.** With `docker stop` on the frontend container, `probe_success{instance="http://frontend:3000/"}` went to **0** while **every `up` series stayed at 1** — which is precisely the gap this exists to close, demonstrated rather than argued. It returned to 1 on restart.

The scheduler, Loki, Grafana and the log shipper are not probed. The scheduler has no health endpoint, but its `/metrics` carries the live engine's metrics, which *Engine Lagging* and *Match Silent* read. On production all four are watched another way: *Workload Unavailable* and *Pod Restarting* see their pods, and *Matches Overdue*, *Matches Failed* and *Matches Stuck Live* see the scheduler's work (see [Alert rules](#alert-rules)). Under Compose, none of the four is watched. Grafana's `:3001/metrics` answers unauthenticated on the internal network and is the obvious next target if its memory curve is ever wanted.

---

## Log aggregation — Loki + Alloy

### Log shipping

On k3s, Alloy ships every pod's logs to Loki. It runs as one Deployment in `monitoring` (`infra/k8s/observability/base/alloy.yaml`) and reads the logs through the Kubernetes API, as its `ClusterRole` allows (configuration: `config.alloy`). Each stream is labelled `service` (the pod's `app.kubernetes.io/name`), `namespace`, `pod` and `container` (the container's name in its pod). For the application, `service` is the Compose service name (`backend`, `frontend`, `scheduler`, `migrate`).

Under Compose, Promtail does the same job. It discovers containers by mounting the Docker socket read-only (`/var/run/docker.sock`) and attaches two labels: `service` (from the `com.docker.compose.service` label) and `container` (Docker's `/docker-backend-1` form).

**Query on `service`, not `container`.** `{service="backend"}` finds the backend's logs in both stacks; the `container` values differ between them.

### Loki

Loki stores and indexes the log stream. It is configured for single-node operation — no replication, in-memory ring, `tsdb` index (schema `v13`, via `tsdb_shipper`) with filesystem chunk storage. Log retention is 31 days (`retention_period: 744h`) and is enforced: the compactor runs with `retention_enabled: true`. Both stacks read `docker/config/loki.yml`: Compose mounts it, and k3s builds Loki's ConfigMap from it. On k3s, Loki is a StatefulSet in `monitoring` and keeps its data on a 10 GiB `local-path` volume.

Loki runs as user `10001:10001` as required by the official Grafana image. It has a 0.5 CPU / 512 MB limit in both stacks, to keep the observability stack from crowding out the application.

---

## Dashboards — Grafana

Grafana is available at `grafana.beyondthearc.app`, behind Cloudflare Access (an email one-time PIN before Grafana's own login — see `docs/infrastructure.md`), and serves as the single interface for logs and metrics. Both datasources — Prometheus and Loki — are provisioned automatically from `docker/config/grafana/provisioning/datasources/datasources.yml` on container start, so no manual setup is required after deployment.

### Dashboards

Dashboards are provisioned as code from `docker/config/grafana/provisioning/dashboards/`. They are committed to the repository and loaded automatically, meaning they survive container recreation without manual export or re-import.

There are **two** dashboards. `backend-overview.json`, titled *Backend Overview*, holds nine panels:

| Panel             | Source     | Query                                                                                                                                          |
| ----------------- | ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| HTTP Request Rate | Prometheus | `rate(http_request_duration_seconds_count[5m])`                                                                                                 |
| Error Rate        | Prometheus | `rate(http_request_duration_seconds_count{status_code=~"5.."}[5m])`                                                                            |
| P95 Latency       | Prometheus | `histogram_quantile(0.95, sum by (le) (rate(http_request_duration_seconds_bucket[5m])))`                                                        |
| Memory Usage      | Prometheus | `process_resident_memory_bytes{job="backend"} / 1024 / 1024`                                                                                    |
| Backend Logs      | Loki       | `{service="backend"}`                                                                                                                          |
| Health Status     | Prometheus | `up{job="backend"}`                                                                                                                            |
| Host CPU Usage    | Prometheus | `clamp_min(100 * (1 - avg(rate(node_cpu_seconds_total{mode="idle"}[5m]))), 0)`                                                                  |
| Host Memory Usage | Prometheus | `(1 - node_memory_MemAvailable_bytes / node_memory_MemTotal_bytes) * 100`                                                                       |
| Host Disk Usage   | Prometheus | `(node_filesystem_size_bytes{mountpoint="/"} - node_filesystem_avail_bytes{mountpoint="/"}) / node_filesystem_size_bytes{mountpoint="/"} * 100` |

Two things about that table are load-bearing rather than incidental. **The Backend Logs panel carries no line filter.** It streams every backend line and leans on `detected_level` (see Log format above) to distinguish them. A `|= "error"` would not do what it looks like it does on JSON output: it matches any line containing that word anywhere — a URL, a message, a header — while matching no pino error line by virtue of its level, since the level is a field rather than the literal text. And **Host Disk Usage is the *Disk Full* alert's own expression and selector, scaled to a percentage**, so the panel and the alert cannot report different numbers for the same filesystem; each host panel also draws its alert threshold as a dashed line.

`containers.json`, titled *Containers*, reads cAdvisor, one line per Compose service:

| Panel                           | Query (`S` = `container_label_com_docker_compose_service`)                                        |
| ------------------------------- | ------------------------------------------------------------------------------------------------- |
| Memory (working set) by service | `sum by (S) (container_memory_working_set_bytes)`                                                 |
| Memory as % of limit            | working set ÷ `container_spec_memory_limit_bytes > 0` — services with a memory limit only           |
| CPU by service (cores)          | `sum by (S) (rate(container_cpu_usage_seconds_total[5m]))`                                        |
| CPU throttling                  | throttled ÷ total `container_cpu_cfs_*periods_total` rates — services with a CPU limit only         |
| OOM kills                       | `sum by (S) (increase(container_oom_events_total[15m]))`                                          |

On k3s the kubelet's cAdvisor has no Compose labels, so the cluster loads its own `containers.json` (`infra/k8s/observability/base/dashboards/`), with the same uid, title and panels: one line per `namespace/container`, the limit read from kube-state-metrics (`kube_pod_container_resource_limits`), and the *% of limit* panel one line per pod, so a rollout shows two for a moment.

Its legend shows *last* and *max* per service, so the peak a limit has to fit is read straight off the memory panel. Unlike Backend Overview it is a classic-schema dashboard (`panels` at the top level), which file provisioning still loads in Grafana 13. Checked end to end against a local cAdvisor, Prometheus and `grafana/grafana:13.0.13`: the dashboard loaded and every panel query returned data, the two limit panels confirmed with a container capped at 64 MB / 0.1 CPU (45% of limit, 100% throttled).

`backend-overview.json` is a **schema v2 document** (`apiVersion: dashboard.grafana.app/v2`): panels live in `spec.elements` and their placement in a separate `spec.layout`. Adding a panel means writing both — an element with no `GridLayoutItem` does not render, and an invalid document is dropped silently at provisioning time. Load an edit into a running Grafana and read it back before trusting it.

### Access

Grafana is served at `grafana.beyondthearc.app` by its own Ingress in the `monitoring` namespace, through Traefik, which passes WebSocket upgrades for live dashboard updates without extra configuration. The subdomain is proxied through Cloudflare like the main site (SSL/TLS Full (strict)) behind Cloudflare Access, and the origin presents a Let's Encrypt certificate issued by cert-manager (`grafana-tls`) — see [`infrastructure.md`](./infrastructure.md). Locally, Grafana is on port 3001.

---

## Alerting

Grafana Alerting fires email notifications via Gmail SMTP when thresholds are crossed, on production only. SMTP credentials (`GF_SMTP_*`) come from the `grafana-smtp` SealedSecret in the production overlay (`infra/k8s/observability/production/`), committed only in its encrypted form. `GF_SERVER_ROOT_URL` is set in the same overlay so that alert notification emails contain correct links back to Grafana.

### Alert rules

| Alert           | Fires when                                                                | For  |
| --------------- | ------------------------------------------------------------------------- | ---- |
| Service Down    | `up{job="backend"} < 1` — Prometheus cannot scrape the backend             | 2m   |
| Backend 5xx Rate | `rate(http_request_duration_seconds_count{status_code=~"5.."}[5m]) > 0.01`                | 5m   |
| High Latency    | backend P95 request duration > 2s                                          | 5m   |
| Memory Pressure | backend RSS > 400MB                                                        | 10m  |
| Disk Full       | root filesystem > 85% used                                                 | 5m   |
| CPU Saturated   | host CPU busy > 80%, averaged over cores — the Host CPU Usage panel's expression | 30m  |
| Endpoint Unreachable | `probe_success < 1` — any probed target stops answering               | 2m   |
| Database Backup Missing | a backup is overdue in R2: the nightly dump after 26 h (the `db-backup` CronJob's `kube_cronjob_status_last_successful_time`), the k3s cluster's weekly CloudNativePG base backup after 170 h (`barman_cloud_cloudnative_pg_io_last_available_backup_timestamp`); or neither metric exists | 5m   |
| WAL Archiving Failing | PostgreSQL's newest WAL archiving attempt failed (`cnpg_pg_stat_archiver_last_failed_time` newer than `…_last_archived_time`); no series, as under Compose, is not an alert | 10m  |
| Pod Restarting  | a container restarted more than 3 times in an hour (`kube_pod_container_status_restarts_total`) | none |
| Container OOM Killed | a container restarted in the last hour, and its last exit was an OOM kill (`kube_pod_container_status_last_terminated_reason`) | none |
| Workload Unavailable | a Deployment, StatefulSet or DaemonSet is missing a ready pod, including a rollout whose new pod never becomes ready while the old one serves | 10m  |
| Matches Overdue | a match that started over an hour ago has no result (`cnpg_bta_matches_overdue`) | 5m  |
| Matches Failed  | a match failed to generate (`cnpg_bta_matches_failed`); nothing retries it, so the alert stays until it is dealt with | none |
| Engine Lagging  | the live engine's last tick is over 30 s behind now (`engine_tick_lag_seconds`) | 2m  |
| Match Silent    | a live match has had no event for 20 minutes, longer than half-time (`engine_silent_matches`) | none |
| Matches Stuck Live | a match is still live five hours after kickoff (`cnpg_bta_matches_stuck_live`) | 5m  |
| Deployment Stuck | an Argo CD Application is not both in sync and healthy (`argocd_app_info`): a deploy that cannot apply, a failed migration among them, leaves the old version serving | 15m  |

*Pod Restarting*, *Container OOM Killed* and *Workload Unavailable* read kube-state-metrics, which only the clusters run: under Compose they have no series, and stay quiet. They cover every namespace. The database pod belongs to no Deployment or StatefulSet (CloudNativePG runs it directly), so *Workload Unavailable* does not see it; *Endpoint Unreachable* probes it, and the two container rules count its restarts. A Job's pod that is OOM-killed without restarting is not counted either: for the nightly dump, *Database Backup Missing* reports the result.

*Deployment Stuck* reads Argo CD's application controller, which a `PodMonitor` scrapes (`infra/k8s/observability/base/prometheus.yaml`). Staging runs no Prometheus, so nothing reports a deploy stuck there. A commit whose images never reached the registry is not a stuck deploy either: Argo CD is never given it, and CI's failure on `main` is the only sign.

*Engine Lagging* and *Match Silent* read the scheduler's own `/metrics`, on port 9100, which a `PodMonitor` scrapes on production (job `scheduler`). It answers in both modes, but the engine's metrics exist only in `ENGINE_MODE=live` (`apps/scheduler/engine.py`): in batch mode the two rules have no series and stay quiet. The engine also serves `engine_tick_duration_seconds`, `engine_live_matches`, `engine_events_written_total` and `engine_lock_held`. Staging, which runs the engine first, has no Prometheus: read them there with `k -n bta port-forward deploy/scheduler 9100` and `curl localhost:9100/metrics`.

*Matches Overdue*, *Matches Failed* and *Matches Stuck Live* see the scheduler's work rather than its pod. CloudNativePG's metrics exporter counts all three in the database (`infra/k8s/database/base/match-queries.yaml`), as a role that may read only `matches.status` and `matches.starts_at`. The database is scraped on production only, so the three rules have no series elsewhere and stay quiet. They would also stay quiet if the query itself failed, for instance without that grant: `cnpg_errors_total{errorUserQueries!=""}` names the error.

**`Backend 5xx Rate` measures an absolute rate, and is now named for it.** `0.01` is 0.01 5xx responses per second — roughly one every 100 seconds, or about three in five minutes — and nothing divides by the total request rate. It was called *High Error Rate* and annotated "exceeded 1%" until 2026-08-16, promising a ratio that no part of the rule computed. The rule was kept and the label fixed, rather than the reverse, because at this deployment's volume a percentage is the wrong instrument rather than the right one worded badly:

- Guaranteed traffic is **0.1 req/s**, all 200s, and all of it counted: the blackbox probe hits `/api/health` every 15s and the backend's own Compose healthcheck every 30s (`1/15 + 1/30`). `HttpMetricsInterceptor` excludes only `/metrics`, not `/api/health`.
- So `0.01/s` is **≈ 10% of idle traffic** — the rule was an order of magnitude *less* trigger-happy than the 1% it advertised, not more.
- A true 1% ratio would fire on **a single 5xx in five minutes**, because one error in ~30 requests is 3.3%. The absolute and ratio forms only coincide at 1 req/s.

What it catches is "5xx responses are being served at all, steadily". The trade-off accepted is that absolute thresholds do not scale with traffic: if sustained volume ever clears ~1 req/s, this wants revisiting as a ratio with a minimum-volume guard, which needs a second query, a `$A / $B` expression and a floor.

What to do when each one fires is in [`docs/runbook.md`](./runbook.md): every rule carries a `runbook_url` annotation pointing at its section, which the alert email shows as a *View runbook* button. A new rule gets a section there and the annotation with it.

The rules are provisioned from `docker/config/grafana/provisioning/alerting/rules.yml`. **Grafana reads that file only at startup.** `docker compose up -d` recreates a container only when its *configuration* changes, and the provisioning directory is a bind mount whose file contents are not part of that hash — so under Compose an alerting change does nothing until Grafana restarts. Datasources (`provisioning/datasources/`) are read the same way. A restart resets the `for:` clocks, which run up to 30 minutes.

**Who watches Grafana.** Every rule above is evaluated on the server it watches, so none can report that server's death, or a disk so full that Grafana stops. On production a CronJob (`infra/k8s/observability/production/heartbeat.yaml`) pings healthchecks.io every five minutes, only if a page and the API answer 200 through Cloudflare and Grafana is healthy. When the pings stop, healthchecks.io e-mails the maintainer: within 15 minutes, its check's period plus grace time. Pause that check before a longer planned outage. The checks run from the server itself, so a fault that only visitors elsewhere see goes unnoticed.

Production's cluster reads the same files (`infra/k8s/observability/base/`, see `infra/k8s/README.md`): its ConfigMaps are built from `docker/config/grafana/provisioning/`, `loki.yml` and `blackbox.yml`. The ConfigMap's name carries a hash of its contents, so a changed file renames it and Argo CD's next sync restarts Grafana, for that change only.

Dashboards need no equivalent: their provider sets no `updateIntervalSeconds`, so Grafana's own poll picks up changes to the dashboard JSON without a restart.

The backend exposes three health endpoints under `/api/health`:

| Endpoint            | Checks                                    | Called by                                     |
| ------------------- | ----------------------------------------- | --------------------------------------------- |
| `GET /health`       | Database, memory heap (300MB), disk (90%) | the `blackbox-http` probe, every 15s; the Compose `healthcheck`, every 30s |
| `GET /health/live`  | None — always returns 200                 | `scripts/ci/boot-check.sh`                    |
| `GET /health/ready` | Database only                             | on k3s, the pod's readiness probe, every 10s, and the frontend's init container |

`/health` returns `200` when all three checks pass and `503` when any fail. `/health/live` and `/health/ready` follow the standard Kubernetes probe split — liveness confirms the process is up, readiness confirms it can handle requests. On k3s the pod's liveness probe is a TCP connect rather than `/health/live`, and readiness is `/health/ready`: a database outage takes the backend out of its Service without restarting it (`infra/k8s/app/base/backend.yaml`). A full disk or a large heap does not: the only replica keeps serving, and *Endpoint Unreachable* reports it through `/health`.

**Which commit is running.** `GET /api/health/live` answers with `commit`, the one the backend's image was built from, and the frontend answers `GET /version.json` with its own. During a rolling update the two can differ. CI's boot check requires both to name the tag it built.

**Two things call `/health` now, and neither is *Service Down*.** That alert evaluates `up{job="backend"}`, which is Prometheus's own scrape of `/metrics` — it detects a backend that has stopped answering, and it never touches the health route. What does: the Compose `healthcheck` below, and the `blackbox-http` probe, whose `probe_success` feeds *Endpoint Unreachable*. So the database, heap and disk indicators inside `/health` now run on a schedule **and** their failure reaches a notification, which was not true when they were filed as dead code reading as a control in place.

**A Compose `healthcheck` is now that caller**, on `backend` (`--spider` against `/api/health`) and on `frontend` (a request to `/`, which the next-intl middleware redirects to `/en`, so it exercises a real render rather than just the port). Both run every 30s.

**Be precise about what that buys, because it is less than it looks.** A Docker health status is not a metric and not an alert:

- **It does not restart anything.** Measured, not assumed: a container held unhealthy for 20 s under `restart: unless-stopped` reported `RestartCount 0` and an unchanged `StartedAt`. Docker's restart policy fires on process *exit*, not on health status — auto-restart on unhealthy needs Swarm mode or an autoheal sidecar, and neither is deployed here.
- **It notifies nobody.** Prometheus scrapes `/metrics`, not Docker's health status, so an unhealthy container produces no series, no `up` change and no alert.

What it does buy: the three indicators execute on a schedule and their verdict shows in `docker compose ps` — so `Up 2 minutes (unhealthy)` is visible at a glance. Turning that verdict into a *notification* is the `blackbox-http` probe's job: it requests the same routes over HTTP, so a failure becomes `probe_success 0` and fires *Endpoint Unreachable*. The healthcheck and the probe overlap deliberately — the healthcheck is what `docker compose ps` reads, the probe is what alerts.

Verified end to end: stopping the database moves the backend to `unhealthy` after ~92 s (three 30 s retries) with the probe log showing `0 0 1 1 1`, and restarting it recovers to `healthy` in ~32 s. Note the probe uses `--spider`, so it records *that* a check failed, not which indicator — read the endpoint directly to find out.

---

## Known limitations

**No distributed tracing.** There is no OpenTelemetry or Tempo integration. For a single-node, single-process backend this is an acceptable omission, but it means there is no unified view of a request crossing the frontend SSR layer and the backend API — only the two log streams and the `x-request-id` that joins them, one query each way.

**The correlation id stops at the API boundary.** It is minted per *backend* request, so the document request the browser made has no id of its own and one page render fans out into several unrelated ids. An id generated at the edge and passed both upstream and back to the client would close this, which would also give a user something quotable when an SSR render fails — the error boundary never sees the backend's id, since a production build replaces a server-thrown error with a generic message plus a `digest` before the client receives it. The edge is Traefik, which has no built-in request id: it would take a Traefik plugin, or the frontend minting the id for its own fetches.

**Probes cover the frontend, the backend and the database; the scheduler, Loki, Grafana and the log shipper are watched only on production, through their pods.** `up` covers only what instruments itself (`backend`, `node`, `prometheus`, and the exporter jobs), which is why the healthchecks alone never closed this: a Docker health status is not a metric and nothing read it. The `blackbox-http`/`blackbox-tcp` probes are what closed it, for the three services a user notices first — verified by stopping the frontend container, which took `probe_success` to 0 while every `up` series stayed at 1. The scheduler's `/metrics` carries the live engine's metrics only in `ENGINE_MODE=live`; it has no health endpoint to probe. On production, kube-state-metrics sees its pod, and *Matches Overdue*, *Matches Failed* and *Matches Stuck Live* see its work. Grafana's `:3001/metrics` is the obvious next target.
