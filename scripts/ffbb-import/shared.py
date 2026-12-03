"""What the import scripts share: the files under ffbb_data/, and BAN's bulk geocoder."""
import csv
import io
import json
from pathlib import Path

import requests

DATA = Path(__file__).parent / "ffbb_data"
# Geocoded from the crawled addresses, so a new crawl deletes them.
CLUB_GEOCODE_CACHE = DATA / "geocode_cache.json"
GYM_GEOCODE_CACHE = DATA / "gym_geocode_cache.json"

BAN_BULK_CSV = "https://api-adresse.data.gouv.fr/search/csv/"


def jsonl_path(name):
    return DATA / f"{name}.jsonl"


def read_jsonl(name):
    """The records of ffbb_data/<name>.jsonl, blank lines skipped."""
    with jsonl_path(name).open(encoding="utf-8") as f:
        return [json.loads(line) for line in f if line.strip()]


def ban_geocode(rows, key, cache_path, timeout, **params):
    """Geocode rows, dicts that share their keys, with BAN's bulk CSV endpoint, sending
    params as its form fields (columns, postcode). Returns {row[key]: BAN's row}, read
    from cache_path when it exists and written there otherwise."""
    if cache_path.exists():
        return json.loads(cache_path.read_text(encoding="utf-8"))

    buf = io.StringIO()
    writer = csv.DictWriter(buf, fieldnames=list(rows[0]))
    writer.writeheader()
    writer.writerows(rows)

    print(f"Geocoding {len(rows)} rows of {cache_path.name} via BAN bulk CSV...")
    resp = requests.post(
        BAN_BULK_CSV,
        files={"data": ("data.csv", buf.getvalue(), "text/csv")},
        data=params,
        timeout=timeout,
    )
    resp.raise_for_status()
    result = {row[key]: row for row in csv.DictReader(io.StringIO(resp.text))}
    cache_path.write_text(json.dumps(result, ensure_ascii=False), encoding="utf-8")
    return result
