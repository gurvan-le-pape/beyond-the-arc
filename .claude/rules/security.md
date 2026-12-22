---
description: A public, read-only API with no authentication — what that forbids, and what to raise rather than work around.
paths:
  - "apps/backend/modules/**"
  - "apps/backend/common/**"
  - "apps/backend/*.ts"
  - "apps/frontend/next.config.js"
  - "apps/frontend/proxy.ts"
  - "apps/frontend/shared/api/**"
  - "infra/terraform/cloudflare/**"
  - "**/package.json"
---

# Security

Upstream sections describe the tools. *Project conventions* says how this repository uses them, each line tagged with where it comes from. What the tags mean, and how much weight each part carries: `CLAUDE.md`, *Rule files*.

## Upstream

- `NEXT_PUBLIC_` variables are compiled into what the browser downloads.
- Generated types are erased: they describe a response and validate nothing. `class-validator` on the DTO does, and `@IsInt()` without `@Max()` accepts `1e9`.
- Express 5's `simple` query parser builds no nested object, which closes a way to prototype pollution. `extended` reopens it.
- A Prisma error's message can name models, columns and constraints.
- React escapes text; `dangerouslySetInnerHTML` does not. No HTML sanitizer is installed here.

## The posture

- `[project]` The API is reachable from the internet, read-only, without authentication or authorization. Every endpoint is readable by anyone, whole.
- `[project]` No real personal data: public data about clubs, committees and leagues, and generated player names.
- `[manifest]` The application limits no rate. Cloudflare does, for the player and match pages only (30 requests in 10 seconds for one address), and challenges unverified bots on them: `infra/terraform/cloudflare/waf.tf`. The API's own paths have no such limit.

## Project conventions

- `[project]` An id in a URL is public. Knowing one is never a reason to grant anything.
- `[project]` No partial access control: no shared secret header, hidden route or obscure id. Half a system invites trust. Raise the need instead.
- `[principle]` An unbounded query is a free bulk download: paginate, and enforce the maximum on the server. A bounded reference dataset can be an exception: `backend.md`, *Endpoints*.
- `[project]` Secrets come from the environment and are never committed. `SENTRY_AUTH_TOKEN` reaches only the image build on `main`.
- `[principle]` Personal data, credentials and request bodies stay out of logs, exception messages, metric labels and Sentry events.
- `[manifest]` CI runs `npm audit` on the lockfiles of the root, the backend and the frontend. Nothing audits `e2e/`'s.
- `[principle]` A change that widens the exposure (more personal data, an unbounded query, a new third party receiving data) says so in its pull request.
