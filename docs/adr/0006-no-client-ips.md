# 0006. No client IP addresses in the cluster's logs

- Status: Accepted
- Decided: 2026-11-28 (#681)

## Context

On k3s (0001), Traefik sits behind k3s's ServiceLB, which rewrites the source address:
Traefik sees every request as coming from `10.42.0.1`, and its JSON access log recorded
that address in its `Client*` fields. Getting the visitor's real address back would take
three changes: `externalTrafficPolicy: Local` on Traefik's Service, Cloudflare's ranges as
trusted proxies, and reading `CF-Connecting-IP`.

The application already keeps IP addresses out of its logs: the backend logs an allowlist
of request headers that excludes every forwarding header (`docs/observability.md`), and
nothing in the code reads `X-Real-IP` or `X-Forwarded-For`.

## Decision

Do not recover client addresses. Traefik's access log drops its `Client*` fields, so no
log line in the cluster carries an address, real or not.

## Alternatives considered

- **Recover the real address** for abuse investigation and in-cluster rate limiting. It
  would put a personal datum on every line of Loki's 31-day retention, against the policy
  the application already follows, for a read-only public site with no accounts.
- **Keep the fields as they were.** They hold the same internal address on every line:
  noise that looks like data.

## Consequences

- Abuse is handled where the addresses are: at Cloudflare, which sees them, through its
  firewall rules and the managed challenge already on the scraped paths.
- Rate limiting, if it is ever needed, belongs at Cloudflare too, not in the cluster.
- Logs can be shared or kept without a privacy review.
