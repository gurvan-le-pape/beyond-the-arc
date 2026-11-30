# 0004. Terraform over the existing accounts, state on R2, read-only tokens by default

- Status: Accepted
- Decided: 2026-11-26 (#638–#642)

## Context

The servers, the volume, the firewalls, the DNS records, Cloudflare Access and the GitHub
repository's settings had all been made by hand in three consoles. Nothing recorded what
they were meant to be, and a change in one console was visible only there.

They were also in production: whatever manages them must take them over without recreating
any of them.

## Decision

- **Terraform imports what exists**, in three stacks
  (`infra/terraform/{hetzner,cloudflare,github}`), with `prevent_destroy` on everything
  whose loss would be an outage: servers, volume, DNS records, Access applications, the
  repository. A stack is done when its plan is empty.
- **The state is on Cloudflare R2** through the S3 backend, locked with `use_lockfile`: a
  conditional write of `<key>.tflock`, so a second operation fails at once instead of
  waiting. The lock was tested by killing a holder mid-operation
  (`infra/terraform/README.md`).
- **Day-to-day tokens are read-only.** Importing and planning only read. A token with
  write access is created for an apply that changes something, scoped to what that apply
  touches, short-lived, and revoked after it. The state is pulled to a local file before
  every apply, since R2 keeps no object versions.
- Values that must not be in a public repository (server addresses, allowed e-mails) are
  sensitive variables read from the maintainer's machine, never committed.

## Alternatives considered

- **HCP Terraform for the state.** Locking and history out of the box, kept as the
  fallback had R2's conditional writes not held. R2 keeps the state with the backups, at
  no cost, under a token limited to its one bucket.
- **OpenTofu.** Ruled out when the plan was framed; the configuration would carry over to
  it unchanged.
- **Recreating the resources under Terraform.** Cleaner state, but downtime and new
  addresses, for no gain over an import.

## Consequences

- Every change to the infrastructure goes through a plan in a pull request first, and the
  plan says exactly what an apply will touch: the DNS cutover was a three-record plan.
- An apply needs a human to create a token, which is deliberate friction.
- The read-only tokens expire and are renewed on a schedule; an expired token shows up as
  a failed plan, not as a failed apply.
- The state holds the sensitive values in clear: it is as secret as the R2 bucket it lives
  in, whose token reaches nothing else.
