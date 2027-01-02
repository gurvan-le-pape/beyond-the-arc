"""What must stay true between the files of the repository, one function per rule. Run
from the repo root:

    python3 scripts/ci/contracts.py [<base commit of the pull request>]

Every rule runs, each problem is one line, and any problem fails. Without a base commit
the rule on migrations, which compares with it, is left out.
"""

import json
import re
import subprocess
import sys
from pathlib import Path

# This repository's own images, which the overlays of infra/k8s pin.
OWN_IMAGES = "ghcr.io/gurvan-le-pape/beyond-the-arc/"
# Named by the documents before they exist (docs/build-order.md). One that exists must
# leave this list.
PLANNED = {
    "docs/addresses.md",
    "docs/load-tests/",
    "docs/openapi.json",
}


def tracked(root, *patterns):
    names = subprocess.check_output(["git", "-C", root, "ls-files", "--", *patterns], text=True)
    return [name for name in names.splitlines() if (root / name).is_file()]


def lines(root, *patterns):
    """(file, line number, line) of the tracked files, comments left out."""
    for name in tracked(root, *patterns):
        command = ""
        for number, line in enumerate((root / name).read_text().splitlines(), 1):
            if line.lstrip().startswith("#"):
                continue
            command += line
            # One command over several lines is one line, numbered by its last.
            if command.endswith("\\"):
                command = command[:-1] + " "
                continue
            yield name, number, command
            command = ""


def tool_versions(root):
    """A package that web and api both name has one version; Sentry's count as one."""

    def installed(app):
        lock = json.loads((root / f"apps/{app}/package-lock.json").read_text())["packages"]
        named = {**lock[""].get("dependencies", {}), **lock[""].get("devDependencies", {})}
        return {
            "@sentry" if name.startswith("@sentry/") else name: lock[f"node_modules/{name}"]["version"]
            for name in named
        }

    web, api = installed("web"), installed("api")
    return [
        f"{name} is {web[name]} in apps/web and {api[name]} in apps/api"
        for name in sorted(web.keys() & api.keys())
        if web[name] != api[name]
    ]


def node_version(root):
    """The version of .nvmrc is the only one named."""
    expected = (root / ".nvmrc").read_text().strip()
    named = re.compile(r"\bnode:(v?\d[\w.]*|(?:lts|latest|current|alpine|slim)\b)|\bnode-version: *[\"']?([\w.]+)")
    return [
        f"{name}:{number} names Node {version}, .nvmrc says {expected}"
        for name, number, line in lines(root, "docker", ".github", "scripts/ci", "e2e", "Makefile", ":!*/test_*.py")
        for match in named.finditer(line)
        if (version := match[1] or match[2]) != expected
    ]


# An image where one is always declared, whatever its tag.
DOCKERFILE = re.compile(r"^\s*(?:FROM(?: --\S+)*|COPY(?: --\S+)*? --from=) *([^\s\"']+)")
YAML = re.compile(r"^\s*(?:- )?(?:image:|uses: docker://) *[\"']?([^\s\"']+)")
# Elsewhere, a name with a version: `postgres:18.7` in a `docker run`.
VERSIONED = re.compile(r"(?<![\w$./@{}:-])([a-z][a-z0-9._/-]*:(?:v?\d[\w.-]*|latest|lts[\w.-]*|alpine[\w.-]*))(?!\S*@sha256:)")
# `api:3000`, a host and its port.
PORT = re.compile(r"[^/]+:\d{4,5}$")


def _images(name, line, stages):
    """The images a line names without their digest."""
    declared = (DOCKERFILE if name.endswith("Dockerfile") else YAML).match(line)
    if declared:
        image = declared[1]
        own = image.startswith((OWN_IMAGES, "$")) or image == "scratch" or image in stages
        # `COPY --from=0`: a stage by its number.
        return [] if own or image.isdigit() or "@sha256:" in image else [image]
    if not re.match(r"scripts/ci/|\.github/|.*image$", name) and not re.search(r"\bdocker (run|create|pull)\b", line):
        return []
    return [image for image in VERSIONED.findall(line) if not PORT.fullmatch(image)]


def image_digests(root):
    """Every image is named with its digest."""
    problems, stages = [], {}
    for name, number, line in lines(root, "docker", "infra", ".github", "scripts/ci", "Makefile"):
        if not re.search(r"Dockerfile|Makefile|\.ya?ml$|\.sh$|image$", name):
            continue
        known = stages.setdefault(name, set())
        problems += [f"{name}:{number} names {image} without its digest" for image in _images(name, line, known)]
        known.update(re.findall(r"^FROM .* AS (\S+)", line, re.IGNORECASE))
    return problems


# What the local stack may use of the machine, which also runs the CI.
PROCESSORS = 6


def local_stack(root):
    """Every service of the local stack has an init process and a processor limit, 6 in all."""
    name = "docker/docker-compose.yml"
    services, inside, service, problems = {}, False, None, []
    for line in (root / name).read_text().splitlines():
        if re.match(r"\S", line) and not line.startswith("#"):
            inside = line.startswith("services:")
            if line.startswith("include:"):
                problems.append(f"{name} includes another file, which this rule does not read")
        elif inside and (found := re.match(r"  ([^\s#].*?):", line)):
            service = services.setdefault(found[1], {})
        elif inside and (found := re.match(r"    (scale|deploy|extends):", line)):
            problems.append(f"{name}: `{found[1]}` changes what a service may use, name its `cpus` only")
        elif inside and (found := re.match(r"    (init|cpus): *[\"']?([\w.]+)", line)):
            service[found[1]] = found[2]
    if not services:
        return [f"{name} names no service"]
    problems += [f"{name}: {key} has no `init: true`" for key, found in services.items() if found.get("init") != "true"]
    limits = {key: float(found.get("cpus", 0)) for key, found in services.items()}
    # Docker reads 0 as no limit.
    problems += [f"{name}: {key} has no `cpus`" for key, limit in limits.items() if not limit]
    if sum(limits.values()) > PROCESSORS:
        problems.append(f"{name} gives its services {sum(limits.values()):g} processors, {PROCESSORS} at most")
    return problems


def runner_limits(root):
    """Every job of the CI first checks the limits of its runner, and starts nothing outside them."""
    name = ".github/workflows/ci.yml"
    text = "\n".join(line for _, _, line in lines(root, name))
    jobs = re.split(r"^  ([\w-]+):$", text.partition("\njobs:\n")[2], flags=re.M)[1:]
    if not jobs:
        return [f"{name} names no job"]
    # What the `docker` of the runners does not see, or passes on unchanged.
    outside = re.compile(r"\bdocker(?: +|-)compose(?![.\w])|/bin/docker\b|\bdocker +-\S.*\b(?:run|create|build)\b")
    return [
        f"{name}: the first step of {job} is not `*limit`"
        for job, body in zip(jobs[::2], jobs[1::2])
        if not re.search(r"^    steps:\n\s*- [&*]limit$", body, re.M)
    ] + [
        f"{file}:{number} starts containers outside the limits of the runners: {found[0]}"
        for file, number, line in lines(root, ".github", "scripts/ci/*.sh")
        if (found := outside.search(line))
    ]


def engine_pins(root):
    """Every package the engine installs has one exact version."""
    return [
        f"{name}:{number} is not pinned with ==: {line}"
        for name, number, line in lines(root, "apps/engine/requirements*.txt")
        if line.strip() and not re.match(r"-r \S+$|[\w.-]+(\[[\w,-]+\])?==\d[\w.]*( *;.*)?( +#.*)?$", line)
    ]


def load_tests(root):
    """No workflow runs the load test."""
    return [
        f"{name}:{number} names k6: the load test never runs from CI"
        for name, number, line in lines(root, ".github")
        if re.search(r"\bk6\b", line)
    ]


def scheduled_season(root):
    """Nothing runs the engine's `season` on a schedule."""
    problems = []
    for name in tracked(root, "infra/k8s"):
        if not re.search(r"\.(ya?ml|json|tpl)$", name):
            continue
        text = "\n".join(line for _, _, line in lines(root, name))
        # A file may hold several objects.
        problems += [
            f"{name} names `season` in a CronJob: a season is written by hand"
            for part in re.split(r"^---.*$", text, flags=re.M)
            if re.search(r"\bkind[\"']?: *[\"']?CronJob\b", part) and re.search(r"\bseason\b", part)
        ]
    return problems


def edited_migrations(root, base):
    """A migration that is merged is never changed."""
    changed = subprocess.check_output(
        ["git", "-C", root, "diff", "--no-renames", "--name-status", "--diff-filter=a", f"{base}...HEAD",
         "--", "apps/api/prisma/migrations"],
        text=True,
    )
    return [
        f"{line.split()[1]} is merged: databases that applied it ignore the change, add a migration instead"
        for line in changed.splitlines()
    ]


def _headings(text):
    """The anchors GitHub gives the headings of a document."""
    seen, anchors = {}, set()
    for heading in re.findall(r"^#+ +(.+)$", re.sub(r"^\s*```.*?^\s*```", "", text, flags=re.M | re.S), re.M):
        words = re.sub(r"\[([^\]]*)\]\([^)]*\)", r"\1", heading).replace("`", "").replace("*", "")
        anchor = re.sub(r"[^\w\- ]", "", words.strip().lower()).replace(" ", "-")
        repeat = seen.get(anchor, 0)
        seen[anchor] = repeat + 1
        anchors.add(f"{anchor}-{repeat}" if repeat else anchor)
    return anchors


# `[a](b "title")`, `[a]: b`, `<img src="b">`.
LINK = re.compile(r"""\]\(<?([^)\s>]+)>?(?:\s+"[^"]*")?\)|^\[[^\]^][^\]]*\]: +(\S+)|(?:src|href)="([^"]+)\"""", re.M)


def _dead_links(root, name, prose):
    for link in LINK.findall(re.sub(r"`[^`\n]*`", "", prose)):
        link = "".join(link)
        if re.match(r"\w+:", link):
            continue
        path, _, anchor = link.partition("#")
        target = (root / name).parent / path if path else root / name
        if not target.exists():
            yield f"{name} links to {link}, which does not exist"
        elif anchor and target.suffix == ".md" and anchor not in _headings(target.read_text()):
            yield f"{name} links to {link}, which no heading makes"


def documents(root):
    """The links, the paths and the `make` targets that the documents name exist."""
    problems = []
    targets = set(re.findall(r"^([a-z][\w-]*):", (root / "Makefile").read_text(), re.M))
    folders = {name.split("/")[0] for name in tracked(root) if "/" in name}

    def exists(name, known):
        if known.startswith("make "):
            return known.removeprefix("make ") in targets
        # From the root, or from the document's own folder.
        if (root / known).exists() or ((root / name).parent / known).exists():
            return True
        # Made by a command: installed packages, reports.
        return subprocess.run(["git", "-C", root, "check-ignore", "-q", known]).returncode == 0

    problems += [
        f"{known} exists: take it out of PLANNED in scripts/ci/contracts.py"
        for known in sorted(PLANNED)
        if (known.startswith("make ") and exists("", known)) or (root / known).exists()
    ]
    for name in tracked(root, "*.md"):
        text = (root / name).read_text()
        prose = re.sub(r"^\s*```.*?^\s*```", "", text, flags=re.M | re.S)
        problems += _dead_links(root, name, prose)
        # A decision record keeps the names of its day.
        if name.startswith("docs/adr/"):
            continue
        # In a sentence, only between backquotes: "make sure" is no target.
        blocks = "\n".join(re.findall(r"^\s*```.*?^\s*```", text, flags=re.M | re.S))
        make = r"make ([a-z][\w-]*)(?![\w*-])"
        targets_named = re.findall(rf"^\s*{make}", blocks, re.M) + re.findall(rf"`{make}", prose)
        named = {f"make {target}" for target in targets_named} | {
            path
            for code in re.findall(r"`([^`\n]+)`", prose)
            if not code.startswith("git ")  # a branch may be named docs/fix
            for path in (word.partition("#")[0] for word in code.split())
            if "/" in path and path.split("/")[0] in folders and re.fullmatch(r"[\w./@\[\]()-]+", path)
        }
        problems += [
            f"{name} names {known}, which does not exist"
            for known in sorted(named - PLANNED)
            if not exists(name, known)
        ]
    return problems


ALERTS = "docs/operations.md"
# The line that makes an item of a list an alert rule: in Grafana's, the query that decides, in
# Prometheus', its name.
ALERT = re.compile(r"""([\s-]*)["']?(?:condition|alert)["']?: .*""")
# What holds rules. One laid out another way must not pass unread.
ALERT_FILE = re.compile(r"""^\s*["']?kind["']?: *["']?PrometheusRule|^["']?groups["']?:""", re.M)


def _alert_rules(text):
    """(line number, text) of each alert rule of a YAML file."""
    of = text.splitlines()
    for number, line in enumerate(of):
        if not (found := ALERT.fullmatch(line)):
            continue
        depth = len(found[1])
        first, last = number, number + 1
        # The dash of its item, however many spaces follow it.
        while first and not re.match(rf"(?= *-)[ -]{{{depth}}}[^ ]", of[first]):
            first -= 1
        while last < len(of) and (not of[last].strip() or of[last].startswith(" " * depth)):
            last += 1
        yield first + 1, "\n".join(of[first:last])


def alert_links(root):
    """Every alert links to its section of docs/operations.md."""
    problems = []
    folders = ("docker/config", "infra/k8s")
    for name in tracked(root, *(f"{folder}/*.{end}" for folder in folders for end in ("yml", "yaml"))):
        text = (root / name).read_text()
        rules = list(_alert_rules(text))
        named = re.findall(r"""\b(?:condition|alert)["']?:""", re.sub(r"^\s*#.*", "", text, flags=re.M))
        if ALERT_FILE.search(text) and (not rules or len(named) > len(rules)):
            problems.append(f"{name} has alert rules that cannot be read: give each key a line of its own")
        for number, rule in rules:
            link = re.search(r"""^[\s-]*runbook_url: *["']?([^\s"']+)""", rule, re.M)
            path, _, anchor = link[1].partition("#") if link else ("", "", "")
            if not path.endswith(f"/blob/main/{ALERTS}"):
                problems.append(f"{name}:{number} is an alert without a link to {ALERTS}")
            elif anchor not in _headings((root / ALERTS).read_text()):
                problems.append(f"{name}:{number} is an alert that links to #{anchor}, which {ALERTS} does not have")
    return problems


RULES = (tool_versions, node_version, image_digests, local_stack, runner_limits, engine_pins, load_tests, scheduled_season, alert_links, documents)


def main():
    root = Path.cwd()
    results = [(rule, rule(root)) for rule in RULES]
    if len(sys.argv) > 1 and sys.argv[1]:
        results.append((edited_migrations, edited_migrations(root, sys.argv[1])))
    for rule, problems in results:
        print(f"{'FAILED' if problems else 'ok':6} {rule.__doc__}")
        for problem in problems:
            print(f"::error::{problem}")
    sys.exit(any(problems for _, problems in results))


if __name__ == "__main__":
    main()
