#!/usr/bin/env python3
"""Assemble prisma/migrations/1_seed_static_data/migration.sql from the
scraped FFBB data (see scrape.py) plus BAN-geocoded club coordinates (see
gym_positions.py).
Metropolitan France only.

Run scrape.py first. Regions/departments aren't scraped - FFBB has no
"list of France's regions" page - they're hardcoded below (REGIONS,
DEPARTMENTS) and regenerated from scratch every run, same as everything
else. This script is fully self-contained: it never reads migration.sql,
only writes it.

Writes directly to migration.sql - it's a tracked file, so `git diff` is
the review step and `git checkout -- <file>` is the undo.

Usage: make refresh-static-data (from the repo root), or directly:
       python3 build_migration.py

With --positions PATH, writes a migration updating the positions of the
already seeded clubs to PATH instead, and leaves the seed alone.
"""
import argparse
import csv
import re
import unicodedata
from collections import Counter
from pathlib import Path

from gym_positions import club_position, coordinates, geocode_gyms
from shared import CLUB_GEOCODE_CACHE, ban_geocode, read_jsonl

HERE = Path(__file__).parent
TARGET_MIGRATION = HERE / "../../apps/backend/prisma/migrations/1_seed_static_data/migration.sql"

# FFBB's own league code -> our regions.code (differs only for PCA, which
# FFBB brands "Ligue du Sud" / code SUD)
LEAGUE_TO_REGION = {
    "ARA": "ARA", "BFC": "BFC", "BRE": "BRE", "COR": "COR", "CVL": "CVL",
    "GES": "GES", "HDF": "HDF", "IDF": "IDF", "NAQ": "NAQ", "NOR": "NOR",
    "OCC": "OCC", "PDL": "PDL", "SUD": "PCA",
}

# Metropolitan France only - not scraped (FFBB has no "list of regions"
# page), this is the actual reference data. (code, name)
REGIONS = [
    ("ARA", "Auvergne-Rhône-Alpes"), ("BFC", "Bourgogne-Franche-Comté"),
    ("BRE", "Bretagne"), ("CVL", "Centre-Val de Loire"), ("COR", "Corse"),
    ("GES", "Grand Est"), ("HDF", "Hauts-de-France"), ("IDF", "Île-de-France"),
    ("NOR", "Normandie"), ("NAQ", "Nouvelle-Aquitaine"), ("OCC", "Occitanie"),
    ("PDL", "Pays de la Loire"), ("PCA", "Provence-Alpes-Côte d'Azur"),
]

# (code, name, region_code)
DEPARTMENTS = [
    ("01", "Ain", "ARA"), ("02", "Aisne", "HDF"), ("03", "Allier", "ARA"),
    ("04", "Alpes-de-Haute-Provence", "PCA"), ("05", "Hautes-Alpes", "PCA"),
    ("06", "Alpes-Maritimes", "PCA"), ("07", "Ardèche", "ARA"),
    ("08", "Ardennes", "GES"), ("09", "Ariège", "OCC"), ("10", "Aube", "GES"),
    ("11", "Aude", "OCC"), ("12", "Aveyron", "OCC"),
    ("13", "Bouches-du-Rhône", "PCA"), ("14", "Calvados", "NOR"),
    ("15", "Cantal", "ARA"), ("16", "Charente", "NAQ"),
    ("17", "Charente-Maritime", "NAQ"), ("18", "Cher", "CVL"),
    ("19", "Corrèze", "NAQ"), ("2A", "Corse-du-Sud", "COR"),
    ("2B", "Haute-Corse", "COR"), ("21", "Côte-d'Or", "BFC"),
    ("22", "Côtes-d'Armor", "BRE"), ("23", "Creuse", "NAQ"),
    ("24", "Dordogne", "NAQ"), ("25", "Doubs", "BFC"), ("26", "Drôme", "ARA"),
    ("27", "Eure", "NOR"), ("28", "Eure-et-Loir", "CVL"),
    ("29", "Finistère", "BRE"), ("30", "Gard", "OCC"),
    ("31", "Haute-Garonne", "OCC"), ("32", "Gers", "OCC"),
    ("33", "Gironde", "NAQ"), ("34", "Hérault", "OCC"),
    ("35", "Ille-et-Vilaine", "BRE"), ("36", "Indre", "CVL"),
    ("37", "Indre-et-Loire", "CVL"), ("38", "Isère", "ARA"),
    ("39", "Jura", "BFC"), ("40", "Landes", "NAQ"),
    ("41", "Loir-et-Cher", "CVL"), ("42", "Loire", "ARA"),
    ("43", "Haute-Loire", "ARA"), ("44", "Loire-Atlantique", "PDL"),
    ("45", "Loiret", "CVL"), ("46", "Lot", "OCC"),
    ("47", "Lot-et-Garonne", "NAQ"), ("48", "Lozère", "OCC"),
    ("49", "Maine-et-Loire", "PDL"), ("50", "Manche", "NOR"),
    ("51", "Marne", "GES"), ("52", "Haute-Marne", "GES"),
    ("53", "Mayenne", "PDL"), ("54", "Meurthe-et-Moselle", "GES"),
    ("55", "Meuse", "GES"), ("56", "Morbihan", "BRE"), ("57", "Moselle", "GES"),
    ("58", "Nièvre", "BFC"), ("59", "Nord", "HDF"), ("60", "Oise", "HDF"),
    ("61", "Orne", "NOR"), ("62", "Pas-de-Calais", "HDF"),
    ("63", "Puy-de-Dôme", "ARA"), ("64", "Pyrénées-Atlantiques", "NAQ"),
    ("65", "Hautes-Pyrénées", "OCC"), ("66", "Pyrénées-Orientales", "OCC"),
    ("67", "Bas-Rhin", "GES"), ("68", "Haut-Rhin", "GES"), ("69", "Rhône", "ARA"),
    ("70", "Haute-Saône", "BFC"), ("71", "Saône-et-Loire", "BFC"),
    ("72", "Sarthe", "PDL"), ("73", "Savoie", "ARA"),
    ("74", "Haute-Savoie", "ARA"), ("75", "Paris", "IDF"),
    ("76", "Seine-Maritime", "NOR"), ("77", "Seine-et-Marne", "IDF"),
    ("78", "Yvelines", "IDF"), ("79", "Deux-Sèvres", "NAQ"),
    ("80", "Somme", "HDF"), ("81", "Tarn", "OCC"),
    ("82", "Tarn-et-Garonne", "OCC"), ("83", "Var", "PCA"),
    ("84", "Vaucluse", "PCA"), ("85", "Vendée", "PDL"), ("86", "Vienne", "NAQ"),
    ("87", "Haute-Vienne", "NAQ"), ("88", "Vosges", "GES"), ("89", "Yonne", "BFC"),
    ("90", "Territoire de Belfort", "BFC"), ("91", "Essonne", "IDF"),
    ("92", "Hauts-de-Seine", "IDF"), ("93", "Seine-Saint-Denis", "IDF"),
    ("94", "Val-de-Marne", "IDF"), ("95", "Val-d'Oise", "IDF"),
]


def sql_str(v):
    if v is None:
        return "NULL"
    v = str(v).strip()
    if v == "":
        return "NULL"
    return "'" + v.replace("'", "''") + "'"


ZIP_CITY_RE = re.compile(r"(\d{5})\s+([A-Za-zÀ-ÿ0-9\-'./() ]+)$")


def parse_zip_city(address):
    """Extract (zip_code, city) from a French address string. FFBB addresses
    reliably end in '<postcode> <CITY>', so this is authoritative - much
    more reliable than geocoding the full free-text address, whose
    venue-name prefixes (e.g. "salle polyvalente") cause BAN's fuzzy matcher
    to occasionally lock onto a same-named venue in a different department.
    """
    if not address:
        return None, None
    m = ZIP_CITY_RE.search(address.strip())
    if not m:
        return None, None
    return m.group(1), m.group(2).strip()


def geocode_clubs(clubs):
    """Bulk-geocode 'zip city' (not the full address - see parse_zip_city)
    via BAN, return dict url -> geocode result."""
    rows = []
    for c in clubs:
        if "error" in c:
            continue
        zip_code, city = parse_zip_city(c.get("address"))
        if not zip_code:
            continue
        rows.append({"url": c["_url"], "query": f"{zip_code} {city}"})
    return ban_geocode(rows, "url", CLUB_GEOCODE_CACHE, 180, columns="query")


def load_excluded_codes():
    """Codes of the FFBB entries that are not clubs, reviewed by hand."""
    with (HERE / "excluded_clubs.csv").open(encoding="utf-8", newline="") as f:
        return {row["code"] for row in csv.DictReader(f)}


def url_parts(url):
    # /ligues/{lig}/comites/{com}/clubs/{club}  or /ligues/{lig}/comites/{com}  or /ligues/{lig}
    parts = url.strip("/").split("/")
    d = {}
    if len(parts) >= 2:
        d["league"] = parts[1]
    if len(parts) >= 4:
        d["committee"] = parts[3]
    if len(parts) >= 6:
        d["club"] = parts[5]
    return d


def name_sort_key(s):
    # Plain string sort isn't locale-aware: 'Î' sorts after every ASCII
    # letter, so "Île-de-France" would land after "Provence..." instead of
    # near "Hauts-de-France" where French alphabetical order puts it.
    return unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode().upper()


def dept_sort_key(code):
    # Corse's 2A/2B replace the old numeric "20": plain string sort would
    # place them after 21-29 (letters compare above digits in ASCII), but
    # they belong right after 19 and before 21, per INSEE's own ordering.
    if code in ("2A", "2B"):
        return (20, code)
    return (int(code), "")


def positions_sql(moves):
    """The UPDATE moving each (code, old position, new position). It names the
    old position, so a club whose position has changed since is left alone."""
    rows = []
    for code, old, new in moves:
        values = ", ".join(sql_str(v) for v in (*(old or (None, None)), *new))
        rows.append(f"({sql_str(code)}, {values})")
    return "\n".join([
        "-- Moves clubs from the centre of their commune to their gym's street.",
        "-- Generated by scripts/ffbb-import/build_migration.py --positions.",
        "-- A club no longer at its seeded position is left alone.",
        "UPDATE clubs AS c",
        "SET latitude = v.latitude::decimal(10,8), longitude = v.longitude::decimal(11,8)",
        "FROM (VALUES",
        ",\n".join(rows),
        ") AS v(code, old_latitude, old_longitude, latitude, longitude)",
        "WHERE c.code = v.code",
        "  AND c.latitude IS NOT DISTINCT FROM v.old_latitude::decimal(10,8)",
        "  AND c.longitude IS NOT DISTINCT FROM v.old_longitude::decimal(11,8);\n",
    ])


def committee_key(url):
    """The key of the committee a league, committee or club URL belongs to: FFBB's
    league code and committee number, e.g. "SUD0405"."""
    parts = url_parts(url)
    return f"{parts['league'].upper()}{parts['committee']}"


def gym_key(club):
    """A club's gym, as (name, address): two clubs share a gym when both match."""
    return (club["gym_name"].strip(), (club.get("gym_address") or "").strip())


def load_sorted(metro_regions):
    """The crawled leagues, committees and clubs, sorted.

    Sorted upfront (not just at output time) so every downstream grouping - gym
    dedup order, club rows - inherits a stable, readable order instead of the
    incidental order scrape.py happened to visit URLs in.

    Committees are grouped by league in the *same* order as the leagues table
    (alphabetical by region name) - sorting by FFBB's own raw league code
    instead would silently disagree with it (e.g. "cor" < "cvl" but
    "Centre-Val-de-Loire" < "Corse", so COR committees would end up before CVL
    committees while the leagues table has it the other way around).
    """
    leagues = read_jsonl("leagues")
    committees = read_jsonl("committees")
    clubs = read_jsonl("clubs")
    region_name_by_code = dict(metro_regions)

    def committee_sort_key(co):
        parts = url_parts(co["_url"])
        region_code = LEAGUE_TO_REGION[parts["league"].upper()]
        return (name_sort_key(region_name_by_code[region_code]), parts.get("committee", ""))

    leagues.sort(key=lambda lg: name_sort_key(lg.get("name") or ""))
    committees.sort(key=committee_sort_key)
    clubs.sort(key=lambda cl: cl.get("code") or "")
    return leagues, committees, clubs


def number_gyms(clubs):
    """One gym per distinct (name, address), coded GYM-1, GYM-2... in club order.
    Returns ({gym key: code}, [gym])."""
    code_by_key = {}
    gyms = []
    for cl in clubs:
        if "error" in cl or not cl.get("gym_name"):
            continue
        key = gym_key(cl)
        if key not in code_by_key:
            code_by_key[key] = f"GYM-{len(gyms) + 1}"
            gyms.append({"code": code_by_key[key], "name": key[0], "address": key[1] or None})
    return code_by_key, gyms


def club_department(club, geocoded, dept_codes):
    """The club's department, from the postcode of its own address, or None.

    Never a single department guessed per committee: some committees genuinely
    cover 2 departments where club counts are too low to justify a standalone
    committee (e.g. SUD/0405 "ALPES-DU-SUD" = dept 04 + dept 05 clubs). Those are
    split into one committee row per department instead of picking a majority
    winner, so no club's department gets silently overridden. Postcode beats
    geocoding here: BAN's fuzzy match on a generic venue name (no street) can
    lock onto a same-named venue in an unrelated department (e.g. "Salle
    Polyvalente" in Var instead of Loire) - the postcode in the club's own
    address is exact and doesn't have that failure mode. Only Corse (postcode
    20xxx covers both 2A and 2B) needs the geocoded citycode as a tiebreaker.
    """
    zip_code, _city = parse_zip_city(club.get("address"))
    if not zip_code:
        return None
    dcode = zip_code[:2]
    if dcode == "20":
        citycode = (geocoded.get(club["_url"]) or {}).get("result_citycode", "")
        return citycode[:2] if citycode[:2] in ("2A", "2B") else None
    return dcode if dcode in dept_codes else None


def resolve_departments(clubs, geocoded, dept_codes):
    """Each club's department, and each committee's departments. Returns
    ({club url: department code}, {committee key: {department code}})."""
    club_dept = {}
    for cl in clubs:
        if "error" in cl:
            continue
        dcode = club_department(cl, geocoded, dept_codes)
        if dcode is not None:
            club_dept[cl["_url"]] = dcode

    depts_by_committee = {}
    for url, dcode in club_dept.items():
        depts_by_committee.setdefault(committee_key(url), set()).add(dcode)

    # Fallback for clubs with no parseable address: if every OTHER club in
    # the same committee agrees on a single department, use it.
    unresolved = [cl["_url"] for cl in clubs if "error" not in cl and cl["_url"] not in club_dept]
    fallback_resolved = 0
    for url in unresolved:
        depts = depts_by_committee.get(committee_key(url))
        if depts and len(depts) == 1:
            club_dept[url] = next(iter(depts))
            fallback_resolved += 1
    print(f"{len(unresolved)} clubs had no parseable address; {fallback_resolved} resolved via committee fallback")
    return club_dept, depts_by_committee


def regions_sql(metro_regions):
    return "INSERT INTO regions (code, name) VALUES\n" + ",\n".join(
        f"({sql_str(c)}, {sql_str(n)})" for c, n in metro_regions
    ) + ";\n"


def departments_sql(metro_departments):
    return "INSERT INTO departments (code, name, region_id) VALUES\n" + ",\n".join(
        f"({sql_str(c)}, {sql_str(n)}, (SELECT id FROM regions WHERE code = {sql_str(r)}))"
        for c, n, r in metro_departments
    ) + ";\n"


def leagues_sql(leagues):
    """The leagues INSERT, and how many rows it has."""
    rows = [
        f"({sql_str(lg['name'])}, {sql_str(lg['address'])}, "
        f"(SELECT id FROM regions WHERE code = {sql_str(LEAGUE_TO_REGION[lg['code']])}))"
        for lg in leagues
        if "error" not in lg
    ]
    return "INSERT INTO leagues (name, address, region_id) VALUES\n" + ",\n".join(rows) + ";\n", len(rows)


def committees_sql(committees, depts_by_committee, committee_name):
    """The committees INSERT, one row per committee and department, and how many
    rows it has. A committee with no department is left out."""
    rows = []
    for co in committees:
        if "error" in co:
            continue
        key = committee_key(co["_url"])
        region_code = LEAGUE_TO_REGION[url_parts(co["_url"])["league"].upper()]
        league_sub = f"(SELECT lg.id FROM leagues lg JOIN regions r ON lg.region_id = r.id WHERE r.code = {sql_str(region_code)})"
        for dept_code in sorted(depts_by_committee.get(key, ())):
            rows.append(
                f"({sql_str(committee_name(key, dept_code, co['name']))}, {sql_str(co['address'])}, "
                f"(SELECT id FROM departments WHERE code = {sql_str(dept_code)}), "
                f"{league_sub})"
            )
    header = "INSERT INTO committees (name, address, department_id, league_id) VALUES\n"
    return header + ",\n".join(rows) + ";\n", len(rows)


def gyms_sql(gyms):
    # The seed runs against 0_init's schema, which still has gyms and clubs.website;
    # migration 20261107130000_drop_gyms_website_team_color drops both afterwards.
    return "INSERT INTO gyms (name, address, code) VALUES\n" + ",\n".join(
        f"({sql_str(g['name'])}, {sql_str(g['address'])}, {sql_str(g['code'])})"
        for g in sorted(gyms, key=lambda g: name_sort_key(g["name"]))
    ) + ";\n"


def club_rows(clubs, ctx):
    """The VALUES rows of the clubs INSERT, and the position moves of --positions.

    ctx holds what the rows are resolved against: club_dept, committee_name_by_key,
    committee_name, gym_code_by_key, geocoded and gym_rows."""
    rows = []
    skipped = []
    moves = []
    reasons = Counter()
    excluded_codes = load_excluded_codes()
    for cl in clubs:
        if "error" in cl or cl["code"] in excluded_codes:
            continue
        key = committee_key(cl["_url"])
        dept_code = ctx["club_dept"].get(cl["_url"])
        if dept_code is None or key not in ctx["committee_name_by_key"]:
            skipped.append(cl["code"])
            continue
        gcode = ctx["gym_code_by_key"].get(gym_key(cl)) if cl.get("gym_name") else None
        zip_code, city = parse_zip_city(cl.get("address"))
        geo = ctx["geocoded"].get(cl["_url"])
        position, reason = club_position(cl, geo, ctx["gym_rows"], dept_code)
        reasons[reason] += 1
        if reason == "gym too far":
            print(f"Gym too far, centre kept: {cl['code']} {cl['name']} | {cl.get('gym_address')}")
        centre = coordinates(geo)
        if position and position != centre:
            moves.append((cl["code"], centre, position))
        lat, lon = position or (None, None)
        # department_id narrows this in case two unrelated committees ever
        # share a name - see committee_name for split ones.
        name = ctx["committee_name"](key, dept_code, ctx["committee_name_by_key"][key])
        rows.append(
            f"({sql_str(cl['code'])}, {sql_str(cl['name'])}, {sql_str(cl.get('address'))}, "
            f"{sql_str(zip_code)}, {sql_str(city)}, {sql_str(lat)}, {sql_str(lon)}, "
            f"{sql_str(gcode)}, {sql_str(name)}, {sql_str(dept_code)})"
        )
    print(f"Skipped {len(skipped)} clubs (committee unresolved)")
    print(f"Positions: {dict(reasons.most_common())}")
    return rows, moves


def clubs_sql(rows):
    # A 4368-row VALUES list with a correlated subquery per row for each
    # foreign key (~13,000 subplan executions in one statement) contributed
    # to a prod incident - sustained CPU/disk load applying this migration.
    # Instead: one VALUES list of raw business keys (gym code, committee name,
    # department code), all resolved in a single set-based join, so Postgres
    # does a handful of hash/merge joins over the whole set instead of
    # thousands of independent per-row lookups. Still matches by business key,
    # not by an assumed auto-increment id. website and gym_id: see gyms_sql.
    return "\n".join([
        "INSERT INTO clubs (code, name, address, website, gym_id, committee_id, zip_code, city, latitude, longitude)",
        "SELECT v.code, v.name, v.address, NULL,",
        "       g.id, c.id, v.zip_code, v.city, v.latitude::decimal(10,8), v.longitude::decimal(11,8)",
        "FROM (VALUES",
        ",\n".join(rows),
        ") AS v(code, name, address, zip_code, city, latitude, longitude, gym_code, committee_name, department_code)",
        "LEFT JOIN gyms g ON g.code = v.gym_code",
        "JOIN departments d ON d.code = v.department_code",
        "JOIN committees c ON c.name = v.committee_name AND c.department_id = d.id;\n",
    ])


def warn_unresolved(committees, depts_by_committee, committee_name_by_key):
    unresolved = [
        committee_key(co["_url"]) for co in committees
        if "error" not in co and committee_key(co["_url"]) not in depts_by_committee
    ]
    if unresolved:
        print(f"WARNING: {len(unresolved)} committees have no resolvable department: {unresolved}")
    dup_names = {n for n, c in Counter(committee_name_by_key.values()).items() if c > 1}
    if dup_names:
        print(f"WARNING: {len(dup_names)} committee names are not unique: {dup_names}")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--positions", type=Path, metavar="PATH")
    args = parser.parse_args()

    metro_regions = sorted(REGIONS, key=lambda t: name_sort_key(t[1]))
    metro_departments = sorted(DEPARTMENTS, key=lambda t: dept_sort_key(t[0]))
    dept_name_by_code = {c: n.upper() for c, n, _ in metro_departments}

    leagues, committees, clubs = load_sorted(metro_regions)
    print(f"Loaded: {len(leagues)} leagues, {len(committees)} committees, {len(clubs)} clubs")
    club_errors = [c for c in clubs if "error" in c]
    committee_errors = [c for c in committees if "error" in c]
    print(f"Errors: {len(club_errors)} clubs, {len(committee_errors)} committees")

    geocoded = geocode_clubs(clubs)
    gym_rows = geocode_gyms(clubs)
    gym_code_by_key, gyms = number_gyms(clubs)
    club_dept, depts_by_committee = resolve_departments(clubs, geocoded, set(dept_name_by_code))

    split_committees = {k: v for k, v in depts_by_committee.items() if len(v) > 1}
    if split_committees:
        print(f"Splitting {len(split_committees)} multi-department committees: {split_committees}")

    def committee_name(key, dept_code, original_name):
        # Split committees (e.g. "AUBE - HAUTE-MARNE") get one row per
        # department, each named after its own department - not the shared
        # merged name - so "committee X/Y" becomes "committee X" and
        # "committee Y", matching how every other (non-merged) FFBB
        # committee is already named after its single department.
        return dept_name_by_code[dept_code] if key in split_committees else original_name

    committee_name_by_key = {committee_key(co["_url"]): co["name"] for co in committees if "error" not in co}
    warn_unresolved(committees, depts_by_committee, committee_name_by_key)

    rows, moves = club_rows(clubs, {
        "club_dept": club_dept, "committee_name_by_key": committee_name_by_key,
        "committee_name": committee_name, "gym_code_by_key": gym_code_by_key,
        "geocoded": geocoded, "gym_rows": gym_rows,
    })
    if args.positions:
        args.positions.write_text(positions_sql(moves), encoding="utf-8")
        print(f"Wrote {len(moves)} moves to {args.positions}")
        return

    league_sql, league_count = leagues_sql(leagues)
    committee_sql, committee_count = committees_sql(committees, depts_by_committee, committee_name)
    TARGET_MIGRATION.write_text("\n".join([
        "-- Static reference data (competition structure, geography),",
        "-- metropolitan France only. Order respects foreign keys:",
        "-- regions -> departments -> leagues -> committees -> gyms -> clubs.",
        "-- No contact details: phones, emails and presidents are FFBB's to",
        "-- publish, and the site links to each organisation's FFBB page.\n",
        regions_sql(metro_regions),
        departments_sql(metro_departments),
        league_sql,
        committee_sql,
        gyms_sql(gyms),
        clubs_sql(rows),
    ]), encoding="utf-8")
    print(f"Wrote {TARGET_MIGRATION} - `git diff` it, then verify with a fresh `prisma migrate deploy` before committing.")
    print('Production has already applied this migration: see docs/data-pipeline.md, "Static data", before landing it.')
    print(f"leagues={league_count} committees={committee_count} gyms={len(gyms)}")


if __name__ == "__main__":
    main()
