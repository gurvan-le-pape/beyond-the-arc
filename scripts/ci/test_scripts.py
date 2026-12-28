"""What the shell scripts of the `contracts` and `sonarcloud` jobs refuse. They need Docker
and the network."""

import base64
import json
import os
import random
import subprocess
import tempfile
import threading
import unittest
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

HERE = Path(__file__).parent
ROOT = HERE.parents[1]


def run(script, *arguments, stdin="", **environment):
    done = subprocess.run(
        [HERE / script, *arguments],
        cwd=ROOT,
        input=stdin,
        env={**os.environ, **environment},
        capture_output=True,
        text=True,
    )
    return done.returncode, done.stdout + done.stderr


class SecretScan(unittest.TestCase):
    def test_a_token_in_a_commit(self):
        # Put together here, so that this file holds nothing shaped like a token.
        token = "ghp_" + "aB3dE5gH7jK9mN1pQ3sT5vW7xY9zA1cD3eF5"
        code, output = run("secret-scan.sh", stdin=f'+token = "{token}"\n')
        self.assertEqual(code, 1, output)
        self.assertIn("leaks found: 1", output)
        self.assertNotIn(token, output)

    def test_nothing_to_read(self):
        code, output = run("secret-scan.sh")
        self.assertEqual(code, 1, output)

    def test_a_sealed_value(self):
        # Forty, since gitleaks takes only some for a secret.
        values = [base64.b64encode(random.Random(seed).randbytes(600)).decode() for seed in range(40)]
        code, output = run("secret-scan.sh", stdin="".join(f"+  password: AgB{value}\n" for value in values))
        self.assertEqual(code, 0, output)
        # The same without the mark of a sealed one.
        code, output = run("secret-scan.sh", stdin="".join(f"+  password: xyz{value}\n" for value in values))
        self.assertEqual(code, 1, output)
        self.assertIn("leaks found: ", output)

    def test_a_token_beside_a_sealed_value(self):
        token = "ghp_" + "aB3dE5gH7jK9mN1pQ3sT5vW7xY9zA1cD3eF5"
        code, output = run("secret-scan.sh", stdin=f"+  password: Ag{'BcD3' * 100} # {token}\n")
        self.assertEqual(code, 1, output)
        self.assertIn("leaks found: ", output)

    def test_a_name_read_from_the_environment(self):
        code, output = run("secret-scan.sh", stdin='+token = os.environ["GITHUB_TOKEN"]\n')
        self.assertEqual(code, 0, output)


class Audit(unittest.TestCase):
    def npm(self, report):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        npm = Path(folder.name) / "npm"
        npm.write_text(f"#!/bin/sh\ncat <<'REPORT'\n{report}\nREPORT\n")
        npm.chmod(0o755)
        return f"{folder.name}:{os.environ['PATH']}"

    def test_a_high_advisory_in_the_site_and_one_in_the_engine(self):
        report = {
            "metadata": {"vulnerabilities": {"high": 1, "critical": 0}},
            "vulnerabilities": {"next": {"name": "next", "range": "<16", "severity": "high"}},
        }
        with tempfile.NamedTemporaryFile("w", suffix=".txt") as requirements:
            requirements.write("urllib3==1.24.1\n")
            requirements.flush()
            code, output = run("audit.sh", requirements.name, PATH=self.npm(json.dumps(report)))
        self.assertEqual(code, 1, output)
        self.assertIn("apps/web ships a package with a high advisory", output)
        self.assertIn("pip-audit refuses", output)
        self.assertRegex(output, r"urllib3 +1\.24\.1")

    def test_no_answer_and_an_engine_without_advisory(self):
        with tempfile.NamedTemporaryFile("w", suffix=".txt") as requirements:
            requirements.write("iniconfig==2.3.1\n")
            requirements.flush()
            code, output = run("audit.sh", requirements.name, PATH=self.npm("no network"))
        self.assertEqual(code, 1, output)
        self.assertIn("NOT CHECKED", output)
        self.assertNotIn("pip-audit refuses", output)

    def test_python_files_alone(self):
        with tempfile.TemporaryDirectory() as folder:
            bad, good = Path(folder, "bad.txt"), Path(folder, "good.txt")
            bad.write_text("urllib3==1.24.1\n")
            good.write_text("iniconfig==2.3.1\n")
            code, output = run("audit.sh", "python", str(bad), str(good))
        self.assertEqual(code, 1, output)
        self.assertIn(f"pip-audit refuses {bad}", output)
        self.assertNotIn(f"pip-audit refuses {good}", output)
        self.assertNotIn("apps/web", output)

    def test_no_python_file_is_not_a_clean_result(self):
        code, output = run("audit.sh", "python")
        self.assertEqual(code, 1, output)
        self.assertIn("NOT CHECKED", output)


class TrivyScan(unittest.TestCase):
    def test_no_image_is_not_a_clean_result(self):
        code, output = run("trivy-scan.sh")
        self.assertEqual(code, 1, output)
        self.assertIn("NOT CHECKED", output)


class SonarFindings(unittest.TestCase):
    """Against a Sonar of the test's own."""

    def ask(self, *arguments, analysed="abc", issues=0, hotspots=0, broken="", answer=None, task="", wait="0"):
        finding = {"component": "key:apps/web/a.ts", "line": 3, "message": "Fix it", "rule": "ts:S1"}

        class Handler(BaseHTTPRequestHandler):
            def do_GET(self):
                name = self.path.split("?")[0].strip("/")
                answers = {
                    "project_pull_requests/list": {"pullRequests": [{"key": "7", "commit": {"sha": analysed}}]},
                    "project_analyses/search": {"analyses": [{"revision": analysed}]},
                    "issues/search": {"total": issues, "issues": [finding] * issues},
                    "ce/task": {"task": {"status": task}},
                    "hotspots/search": {"paging": {"total": hotspots}, "hotspots": [finding] * hotspots},
                }
                status, body = 200, json.dumps(answers[name])
                if name == broken:
                    status, body = answer or (500, "")
                self.send_response(status)
                self.end_headers()
                self.wfile.write(body.encode())

            def log_message(self, *_):
                pass

        server = HTTPServer(("127.0.0.1", 0), Handler)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            address = f"http://127.0.0.1:{server.server_port}"
            with tempfile.NamedTemporaryFile("w") as report:
                report.write("ceTaskId=t1\n" if task else "")
                report.flush()
                return run(
                    "sonar-findings.sh", *arguments, SONAR_API=address, SONAR_TOKEN="", WAIT=wait, REPORT=report.name
                )
        finally:
            server.shutdown()
            server.server_close()

    def test_clean(self):
        for arguments in (("pr", "7", "abc"), ("main", "abc")):
            code, output = self.ask(*arguments)
            self.assertEqual((code, output), (0, "No open Sonar finding.\n"))
        code, output = self.ask("pr", "7", "abc", task="SUCCESS")
        self.assertEqual((code, output), (0, "No open Sonar finding.\n"))

    def test_a_finding_or_a_hotspot(self):
        for planted in ({"issues": 1}, {"hotspots": 1}):
            code, output = self.ask("pr", "7", "abc", **planted)
            self.assertEqual(code, 1, output)
            self.assertIn("apps/web/a.ts:3  Fix it", output)

    def test_no_answer_is_never_clean(self):
        unreadable = [
            {"broken": name, "answer": answer}
            for name in ("issues/search", "hotspots/search")
            for answer in (None, (200, ""), (302, ""), (200, "{}"), (200, "<html>"))
        ]
        for planted in (
            {"analysed": "older"},
            {"broken": "project_pull_requests/list"},
            # The commit is listed, its findings cannot be searched yet.
            {"task": "IN_PROGRESS"},
            {"task": "FAILED"},
            # A scan that left no task.
            {"wait": "1"},
            *unreadable,
        ):
            with self.subTest(planted):
                code, output = self.ask("pr", "7", "abc", **planted)
                self.assertEqual(code, 0, output)
                self.assertIn("NOT CHECKED", output)
                self.assertNotIn("No open Sonar finding", output)


if __name__ == "__main__":
    unittest.main()
