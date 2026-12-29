"""Empties what Cloudflare keeps for the site's address, once a season is written.

https://developers.cloudflare.com/cache/how-to/purge-cache/purge-by-hostname/
"""

import http.client
import json
import os
import urllib.request

ZONES = "https://api.cloudflare.com/client/v4/zones"
PATIENCE_SECONDS = 30
# The site's address, the zone it is in, and a token that can empty it and nothing else.
SETTINGS = ("SITE_HOST", "CLOUDFLARE_ZONE_ID", "CLOUDFLARE_PURGE_TOKEN")


class NotEmptied(Exception):
    """Cloudflare may still hold pages of before."""


def empty() -> str | None:
    """The address emptied, this one only and never the whole zone. None where no Cloudflare
    is set, as on a developer's machine."""
    values = {name: os.environ.get(name, "").strip() for name in SETTINGS}
    if not any(values.values()):
        return None
    # Never the value itself, which may be the token.
    if wrong := [name for name, value in values.items() if len(value.split()) != 1]:
        raise NotEmptied(f"{', '.join(wrong)} not set, or with a space inside")
    host, zone, token = values.values()
    request = urllib.request.Request(
        f"{ZONES}/{zone}/purge_cache",
        data=json.dumps({"hosts": [host]}).encode(),
        headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"},
    )
    try:
        with urllib.request.urlopen(request, timeout=PATIENCE_SECONDS) as answer:
            emptied = json.load(answer)["success"]
    # A refusal and a silence are both OSError; the others are answers of another shape.
    except (OSError, http.client.HTTPException, ValueError, KeyError, TypeError) as error:
        raise NotEmptied(f"{type(error).__name__}, {error}") from error
    if emptied is not True:
        raise NotEmptied("it answered that it did not")
    return host
