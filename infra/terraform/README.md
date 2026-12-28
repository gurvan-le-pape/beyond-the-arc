# Terraform

One root per provider, one state each, so a plan in one cannot touch another and each
needs only its own token:

| Stack | Manages | State key |
|---|---|---|
| `github/` | repository, `main` and `v0` rulesets, repository variables, the `build` and `staging` environments and their variables | `github/terraform.tfstate` |
| `cloudflare/` | `beyondthearc.app` zone, its DNS records, cache, firewall and rate-limit rules, the Access applications of Grafana and staging, with their policies, the `bta-db-backups` R2 bucket with its lock and lifecycle rules, staging's `bta-staging-db-backups` | `cloudflare/terraform.tfstate` |
| `hetzner/` | the two servers (`bta-prod-k3s`, `bta-staging-k3s`), their IPv4 primary IPs, the firewall they share | `hetzner/terraform.tfstate` |

Terraform imports what exists. Nothing here creates a server, a volume, a bucket or a
repository, and every imported resource that holds data carries `prevent_destroy`. The
only resources it creates are rules on an imported resource: the R2 bucket lock and
lifecycle rules, which the provider cannot import (`cloudflare/r2.tf`), and what protects
the branch `v0` and lets it build (`github/main.tf`).
Secrets stay out of Terraform: a managed secret's value would land in the state.

## Running it

Terraform runs only on the maintainer's machine, through `tf.sh`, in the same pinned
image CI uses (`.terraform-image`). CI runs `fmt` and `validate` with no backend and no
credentials (`scripts/ci/lint-infra.sh`): the runners are persistent and hold the Docker
socket, so they hold no infrastructure token.

```bash
infra/terraform/tf.sh github init
infra/terraform/tf.sh github plan
```

Credentials live in `~/.config/bta-terraform/` (mode 600, outside the repository):

- `r2.env`: `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` and `R2_ACCOUNT_ID` (or
  `AWS_ENDPOINT_URL_S3`), from an R2 token with Object Read & Write on the
  `bta-terraform-state` bucket only.
- `<stack>.env`: the provider token, read-only (`github.env`: `GITHUB_TOKEN`, a
  fine-grained token on this repository with read access to Administration,
  Environments, Variables and Metadata). Importing and planning only read; a write token
  is created for an apply that changes something, and only then. When a plan fails for
  lack of permission, add the read permission it names, nothing else.
  `cloudflare.env`: `CLOUDFLARE_API_TOKEN`, read-only on the zone (Zone, DNS, Cache Rules, Zone
  WAF; Analytics too, for reading its traffic), on Access and on R2 (Workers R2 Storage
  Read).
  `hetzner.env`: `HCLOUD_TOKEN`, a Read token of the one Hetzner project.
- `<stack>.vars.env`: `TF_VAR_*` values that must not be in a public repository
  (`cloudflare.vars.env`: `TF_VAR_origin_ipv4` (`ssh -G bta-prod-k3s`),
  `TF_VAR_staging_origin_ipv4` (`ssh -G bta-staging-k3s`), `TF_VAR_staging_ci_token_id`
  (the id of the Access service token `bta-staging-ci`, which is not its Client ID),
  `TF_VAR_grafana_allowed_emails` as a JSON list). Their variables are `sensitive`, so a plan prints `(sensitive value)`
  instead of them; the state still holds them in clear.

Anything else a plan prints, mask before pasting it anywhere.

### Importing a value from a sensitive variable

An import does not record that an attribute comes from a sensitive variable, so the
first plan after it shows `~ attr = (sensitive value)` and counts an update although
nothing differs. Check with `show -json` that before and after are equal, then apply
that plan: only the state changes, the provider sends nothing (tried on 2026-11-26 with
a read-only token: no error, the records' `modified_on` unchanged).

## State and locking

The state is on Cloudflare R2 through the S3 backend, locked by `use_lockfile`: Terraform
creates `<key>.tflock` next to the state with a conditional write, so a second operation
fails instead of waiting. R2 keeps no object versions: run
`tf.sh <stack> state pull > ~/backups/<stack>-$(date +%F).tfstate` before any apply.

### A lock left behind

A Terraform process killed mid-operation (`kill -9`, a closed terminal, a crash) leaves
its `.tflock`, and every later operation fails with `Error acquiring the state lock`,
printing the lock's `ID`, who took it and when. Make sure that process is really gone,
then:

```bash
infra/terraform/tf.sh <stack> force-unlock <ID>
```

Never force-unlock a lock whose holder may still be running: that is the case the lock
exists for.

### Proving the lock

To check the lock still works on R2 (after a Terraform upgrade, say), in a throwaway
stack with its own state key:

```bash
mkdir infra/terraform/lock-proof
cat > infra/terraform/lock-proof/main.tf <<'TF'
terraform {
  backend "s3" {
    bucket                      = "bta-terraform-state"
    key                         = "lock-proof/terraform.tfstate"
    region                      = "auto"
    use_lockfile                = true
    use_path_style              = true
    skip_credentials_validation = true
    skip_region_validation      = true
    skip_requesting_account_id  = true
    skip_metadata_api_check     = true
    skip_s3_checksum            = true
  }
}
resource "terraform_data" "proof" {}
TF
infra/terraform/tf.sh lock-proof init -input=false
# 1. An apply holds the lock while it waits for approval (never answer it).
sleep 300 | TF_CONTAINER_NAME=tf-lock-holder infra/terraform/tf.sh lock-proof apply &
# 2. A second operation is refused: "Error acquiring the state lock".
infra/terraform/tf.sh lock-proof plan -lock-timeout=0
# 3. Kill the holder hard: the .tflock stays, the next operation is still refused.
docker kill tf-lock-holder
infra/terraform/tf.sh lock-proof plan -lock-timeout=0
# 4. Remove it with the ID printed above; the plan then runs.
infra/terraform/tf.sh lock-proof force-unlock -force <ID>
infra/terraform/tf.sh lock-proof plan -lock-timeout=0
rm -r infra/terraform/lock-proof
```

`terraform_data` is Terraform's built-in resource and creates nothing outside the state;
since the apply is never approved, no state is written either.
