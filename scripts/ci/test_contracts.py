"""Each rule of contracts.py refuses a planted mistake and accepts its correct form."""

import json
import subprocess
import tempfile
import unittest
from pathlib import Path

import contracts

DIGEST = "@sha256:" + "a" * 64


def lock(**versions):
    names = {name.replace("sentry_", "@sentry/"): version for name, version in versions.items()}
    return json.dumps(
        {
            "packages": {
                "": {"devDependencies": names},
                **{f"node_modules/{name}": {"version": version} for name, version in names.items()},
            }
        }
    )


class Rules(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name)
        self.git("init", "-q", "-b", "main")

    def git(self, *arguments):
        command = ["git", "-C", self.root, "-c", "user.name=t", "-c", "user.email=t@t.invalid", *arguments]
        return subprocess.check_output(command, text=True).strip()

    def write(self, name, text):
        path = self.root / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text)
        self.git("add", "-A")

    def refuses(self, rule, name, bad, good, *words):
        """`bad` in the file is one problem that says `words`, `good` is none."""
        self.write(name, bad)
        problems = rule(self.root)
        self.assertEqual(len(problems), 1, problems)
        for word in words:
            self.assertIn(word, problems[0])
        self.write(name, good)
        self.assertEqual(rule(self.root), [])

    def test_a_scheduled_season(self):
        cron = "kind: {}\nspec:\n  args: [{}]\n"
        self.refuses(
            contracts.scheduled_season,
            "infra/k8s/v1/base/season.yaml",
            "kind: Service\n---\n" + cron.format("CronJob", "season, '2027'"),
            # By hand, beside something else on a schedule.
            cron.format("Job", "season, '2027'") + "---\n# after the season\n" + cron.format("CronJob", "purge"),
            "season.yaml names `season` in a CronJob",
        )
        self.refuses(
            contracts.scheduled_season,
            "infra/k8s/apps/templates/season.json",
            '{"kind": "CronJob", "args": ["season"]}',
            '{"kind": "Job", "args": ["season"]}',
        )

    def test_an_alert_that_leads_nowhere(self):
        self.write("docs/operations.md", "# Operations\n\n## The engine is behind\n")
        link = "https://github.com/a/b/blob/main/docs/operations.md#the-engine-is-behind"
        grafana = (
            "groups:\n  - name: one\n    rules:\n{}"
            "      - title: Fine\n        condition: C\n        annotations:\n"
            f"          runbook_url: {link}\n"
        )
        rule = (
            "      - title: Behind\n        condition: C\n        data:\n          - refId: A\n\n"
            "        annotations:\n          {}\n"
        )
        good = grafana.format(rule.format(f"runbook_url: {link}"))
        name = "docker/config/grafana/provisioning/alerting/rules.yml"
        for url, *words in (
            ("summary: nothing", ":4 is an alert without a link to docs/operations.md"),
            (f"runbook_url: {link.replace('operations', 'runbook')}", ":4 is an alert without a link"),
            (f"runbook_url: {link}-now", ":4", "#the-engine-is-behind-now", "does not have"),
            (f"runbook_url: {link.partition('#')[0]}", ":4"),
        ):
            self.refuses(contracts.alert_links, name, grafana.format(rule.format(url)), good, *words)
        unlinked = grafana.format(rule.format("summary: nothing"))
        for key in ("condition: threshold", "condition: C # decides", '"condition": "C"'):
            bad = unlinked.replace("condition: C", key, 1)
            self.refuses(contracts.alert_links, name, bad, good, ":4 is an alert without")
        for bad, *words in (
            (good.replace("blob/main", "blob/v0", 1), ":4 is an alert without"),
            ("groups:\n  - rules:\n      - {title: One, condition: C}\n", "cannot be read"),
            (good + "      - {title: Three, condition: C}\n", "cannot be read"),
            (
                "groups:\n  - rules:\n      -   title: One\n          condition: C\n          annotations:\n"
                f"            runbook_url: {link}\n      -   title: Two\n          condition: C\n",
                ":7 is an alert without",
            ),
        ):
            self.refuses(contracts.alert_links, name, bad, good, *words)
        prometheus = (
            "spec:\n  groups:\n    - rules:\n        - alert: Behind\n          expr: up == 0\n"
            "          annotations:\n            runbook_url: '{}'\n"
        )
        self.refuses(
            contracts.alert_links, "infra/k8s/observability/base/rules.yaml",
            prometheus.format(f"{link}-now"), prometheus.format(link), ":4",
        )

    def test_a_tool_at_two_versions(self):
        self.write("apps/api/package-lock.json", lock(typescript="6.0.3", sentry_nestjs="11.28.0", jest="30.5.2"))
        self.refuses(
            contracts.tool_versions,
            "apps/web/package-lock.json",
            lock(typescript="6.0.2", sentry_nextjs="11.28.0", vitest="5.1.2"),
            lock(typescript="6.0.3", sentry_nextjs="11.28.0", vitest="5.1.2"),
            "typescript is 6.0.2 in apps/web and 6.0.3 in apps/api",
        )
        self.write("apps/web/package-lock.json", lock(sentry_nextjs="11.27.0"))
        self.assertEqual(len(contracts.tool_versions(self.root)), 1)

    def test_another_node(self):
        self.write(".nvmrc", "24.12.0\n")
        self.refuses(
            contracts.node_version,
            "docker/web/Dockerfile",
            "FROM node:24.11.0-alpine\n",
            "FROM node:24.12.0-alpine\n",
            "Node 24.11.0",
        )
        self.refuses(
            contracts.node_version,
            ".github/workflows/ci.yml",
            '          node-version: "24"\n',
            "          node-version-file: .nvmrc\n",
        )
        self.refuses(
            contracts.node_version,
            "docker/api/Dockerfile",
            f"FROM node:lts-alpine{DIGEST}\n",
            "COPY --chown=node:node . .\nUSER node:node\n",
        )

    def test_an_image_without_its_digest(self):
        for name, line in {
            "docker/web/Dockerfile": "FROM node:24-alpine{} AS build\nFROM build\nCOPY --from=build /a /a\nFROM scratch\n",
            "docker/api/Dockerfile": "FROM --platform=linux/amd64 node{}\n",
            "infra/k8s/base/app.yaml": "        - image: grafana/loki:3.7.1{}\n",
            "scripts/ci/boot.sh": 'docker run -p 127.0.0.1:80:80 -d "postgres:18.7{}" sh -c "curl localhost:3000"\n',
            ".github/workflows/ci.yml": "            docker run postgres:18.7{}\n",
            "scripts/ci/.postgres-image": "postgres:18.7{}\n",
            "docker/engine/Dockerfile": "COPY --from=ghcr.io/astral-sh/uv:0.9{} /uv /uv\n",
            ".github/workflows/scan.yml": "      - uses: docker://alpine:3.20{}\n",
            ".github/actions/build/action.yml": "        docker run grafana/loki:latest{} && nc -z api:3000\n",
            "infra/ansible/restore.sh": "pg_dump -Z zstd:3\nFROM matches\ndocker run --rm \\\n  postgres:18.7{}\n",
            "Makefile": "\tdocker run postgres:18.7{}\n",
            "docker/docker-compose.yml": "    image: postgres:18.7{}\n",
        }.items():
            with self.subTest(name):
                self.refuses(contracts.image_digests, name, line.format(""), line.format(DIGEST), f"{name}:")

    def test_a_local_service_without_its_limits(self):
        def stack(web="    init: true\n    cpus: 2\n", database_cpus="4"):
            return (
                "name: local\n\nservices:\n  # The site.\n  web:\n" + web + "    environment:\n      cpus: 9\n"
                f"  database:\n    init: true\n    cpus: {database_cpus}\n\nvolumes:\n  database:\n"
            )

        for bad, *words in (
            (stack(web="    cpus: 2\n"), "web", "init"),
            (stack(web="    init: false\n    cpus: 2\n"), "web", "init"),
            (stack(web="    init: true\n"), "web", "cpus"),
            (stack(web="    init: true\n    cpus: 0\n"), "web", "cpus"),
            (stack(web="    init: true\n    # cpus: 2\n"), "web", "cpus"),
            (stack(database_cpus="4.5"), "6.5 processors, 6 at most"),
            ("services: {}\n", "names no service"),
            (stack(web="    init: true\n    cpus: 2\n    scale: 9\n"), "scale"),
            ("include: [other.yml]\n" + stack(), "includes"),
            (stack().replace("volumes:", '  "my.db":\n    init: true\nvolumes:'), "my.db", "cpus"),
        ):
            with self.subTest(bad):
                self.refuses(contracts.local_stack, "docker/docker-compose.yml", bad, stack(), *words)

    def test_runner_limits(self):
        def ci(first):
            limit = "    steps:\n      # Why.\n      - &limit\n        name: Limits\n"
            return f"on:\n  push:\n\njobs:\n  web:\n{limit}\n  gate:\n    if: always()\n    steps:\n{first}"

        for bad in ("      - name: Checkout\n      - *limit\n", "      # - *limit\n      - name: Checkout\n"):
            with self.subTest(bad):
                self.refuses(contracts.runner_limits, ".github/workflows/ci.yml", bad=ci(bad), good=ci("      - *limit\n"))
        for bad in ("docker compose up", "/usr/bin/docker run a", "docker --debug run a"):
            with self.subTest(bad):
                self.refuses(contracts.runner_limits, "scripts/ci/x.sh", bad=f"{bad}\n", good="docker run a docker-compose.yml\n")
        self.write(".github/workflows/ci.yml", "on:\n  push:\n")
        self.assertEqual(len(contracts.runner_limits(self.root)), 1)

    def test_an_engine_package_not_pinned(self):
        for bad in ("psycopg>=3.3", "psycopg", "psycopg==3.*"):
            self.refuses(
                contracts.engine_pins,
                "apps/engine/requirements.txt",
                f"# Declared.\n{bad}\n",
                "psycopg[binary]==3.3.10  # why\ncolorama==1.0 ; os_name == 'nt'\n\n-r other.txt\n",
                bad,
            )

    def test_a_load_test_in_ci(self):
        self.write("load/match.sh", "k6 run match.js\n")
        self.refuses(contracts.load_tests, ".github/workflows/ci.yml", "run: k6 run load\n", "run: make e2e\n")

    def test_a_merged_migration_edited(self):
        self.write("apps/api/prisma/migrations/1_first/migration.sql", "CREATE TABLE a ();\n")
        self.git("commit", "-qm", "first")
        base = self.git("rev-parse", "HEAD")

        self.write("apps/api/prisma/migrations/2_second/migration.sql", "CREATE TABLE b ();\n")
        self.git("commit", "-qm", "second")
        self.assertEqual(contracts.edited_migrations(self.root, base), [])

        self.write("apps/api/prisma/migrations/1_first/migration.sql", "CREATE TABLE c ();\n")
        self.git("commit", "-qm", "edit")
        self.assertEqual(len(contracts.edited_migrations(self.root, base)), 1)

        self.git("mv", "apps/api/prisma/migrations/1_first", "apps/api/prisma/migrations/3_first")
        self.git("commit", "-qm", "rename")
        self.assertEqual(len(contracts.edited_migrations(self.root, base)), 1)

    def test_a_document_that_names_nothing(self):
        self.write("Makefile", "e2e:\n\ttrue\n")
        self.write(".gitignore", "node_modules/\n")
        self.write("docs/adr/0001.md", "`docs/gone.md` was there.\n")
        self.write("docs/operations.md", "# Operations\n\n```\n# restore\n```\n\n## Way back\n\n## Way back\n")
        for bad, good in {
            "[a](docs/operations.md#restore)": "[a](docs/operations.md#way-back-1)",
            "[a](docs/gone.md)": "[a](docs/operations.md) and [b](https://example.com/gone.md)",
            "[a](#nothing)": "[a](#title)",
            '[a](docs/gone.md "The way back")': '[a](docs/operations.md "The way back")',
            "[a]: docs/gone.md": "[a]: docs/operations.md",
            '<img src="docs/gone.png">': '<img src="docs/operations.md">',
            "`docs/gone.sh pr 7`": "`docs/operations.md#way-back`",
            "`docs/gone.md`": "`docs/operations.md`, `docs/node_modules/x.js`, `a/b`",
            "`make gone`": "`make e2e` and `make check-*`,\nmake sure of it, `git push origin docs/fix`\n\n[^1]: Because",
            "```bash\nmake gone\n```": "```bash\nmake e2e\n```",
        }.items():
            with self.subTest(bad):
                self.refuses(contracts.documents, "README.md", f"# Title\n\n{bad}\n", f"# Title\n\n{good}\n", "README.md")

    def test_a_planned_document_that_exists(self):
        self.write("Makefile", "")
        self.write("README.md", "`docs/addresses.md` comes with step 5.\n")
        self.assertEqual(contracts.documents(self.root), [])
        self.write("docs/addresses.md", "# Addresses\n")
        self.assertEqual(len(contracts.documents(self.root)), 1)


if __name__ == "__main__":
    unittest.main()
