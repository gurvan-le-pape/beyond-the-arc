# The zone's cache rules (the http_request_cache_settings phase, one ruleset per zone).
#
# For the released site, on the branch v0. A live match's page polls GET /api/matches/<id> every 5 seconds, and the API answers it
# with Cache-Control: public, s-maxage=5 (LIVE_MATCH_CACHE_CONTROL in
# its API's cache-ttls.ts). This rule makes those responses eligible
# for the edge cache, so every viewer of a match costs the origin one request per 5
# seconds between them (ADR 0008, Delivery to the browser).
#
# bypass_by_default: the edge keeps a response only as long as its own Cache-Control
# says, and not at all without one. Every other match, and every other route under the
# prefix (/player-stats), is sent with no Cache-Control and so is never kept: a cached
# scheduled match would hide its tip-off, a cached completed one would be harmless but is
# not needed. The browser keeps nothing either (s-maxage is for shared caches only).
#
# Written with a read-only token's plan in mind: the token needs Zone > Cache Rules Read
# to plan, and an apply needs a token with Cache Rules Edit (README.md, Credentials).
resource "cloudflare_ruleset" "cache" {
  zone_id     = local.zone_id
  name        = "Cache rules"
  description = "Edge caching of live match responses"
  kind        = "zone"
  phase       = "http_request_cache_settings"

  rules = [
    {
      ref         = "live_match"
      description = "A match's detail, kept as long as its own Cache-Control says (live: 5 s)"
      expression  = "starts_with(http.request.uri.path, \"/api/matches/\")"
      action      = "set_cache_settings"
      action_parameters = {
        cache = true
        edge_ttl = {
          mode = "bypass_by_default"
        }
        browser_ttl = {
          mode = "respect_origin"
        }
      }
      enabled = true
    },
  ]
}
