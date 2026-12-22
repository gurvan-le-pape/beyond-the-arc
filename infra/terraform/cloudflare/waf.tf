# The zone's own firewall rules: one ruleset per phase, holding every rule of that phase.
# A rule added in the dashboard shows up in the next plan as one to delete: copy it here
# before applying. The account is on Cloudflare's Free plan, which allows one rate-limit
# rule per zone. Planning needs Zone > Zone WAF > Read (README.md, Credentials).

locals {
  # The pages scrapers walk through: one per player and one per match, in both languages.
  scraped_pages = join(" or ", [
    for prefix in ["/en/players/", "/fr/players/", "/en/matches/", "/fr/matches/"] :
    "starts_with(http.request.uri.path, \"${prefix}\")"
  ])

  # Crawlers that collect training data. robots.txt stays readable, so a bot can learn it
  # is not welcome.
  blocked_ai_bots = join(" or ", [
    for bot in ["Amazonbot", "Bytespider", "CCBot", "ClaudeBot", "GPTBot", "meta-externalagent"] :
    "(http.user_agent contains \"${bot}\")"
  ])
}

resource "cloudflare_ruleset" "firewall" {
  zone_id = local.zone_id
  name    = "default"
  kind    = "zone"
  phase   = "http_request_firewall_custom"

  rules = [
    {
      # The ref by which the dashboard's AI Crawl Control page finds its rule.
      ref         = "[CF AI Audit]"
      description = "AI Crawl Control - Block AI bots by User Agent"
      expression  = "(http.request.uri.path ne \"/robots.txt\" and (${local.blocked_ai_bots}))"
      action      = "block"
      enabled     = true
    },
    {
      # cf.client.bot: the crawlers Cloudflare has verified, search engines included.
      # Not on staging: Access already guards it, and runs after this rule, so CI's
      # journeys would meet the challenge. The rate limit below does cover staging: on the
      # Free plan its expression takes no host.
      ref         = "18b471299a004c3aa21f6a7210afc2a3"
      description = "Challenge unverified bots on player and match pages"
      expression  = "(${local.scraped_pages}) and not cf.client.bot and http.host ne \"staging.beyondthearc.app\""
      action      = "managed_challenge"
      enabled     = true
    },
  ]

  lifecycle {
    prevent_destroy = true
  }
}

resource "cloudflare_ruleset" "rate_limit" {
  zone_id = local.zone_id
  name    = "default"
  kind    = "zone"
  phase   = "http_ratelimit"

  rules = [
    {
      ref         = "ea64f46b90bc483284360bfed6d4d1cc"
      description = "Throttle player and match pages"
      expression  = "(${local.scraped_pages})"
      action      = "block"
      ratelimit = {
        characteristics     = ["ip.src", "cf.colo.id"]
        period              = 10
        requests_per_period = 30
        mitigation_timeout  = 10
      }
      enabled = true
    },
  ]

  lifecycle {
    prevent_destroy = true
  }
}
