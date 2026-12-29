import gzip
import os
import socket
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

import pytest

SRC = Path(__file__).parents[1] / "src"
PATIENCE = 20


@pytest.fixture
def sentry():
    """A Sentry of the test's own: `received` is everything sent to it, headers included."""

    class Handler(BaseHTTPRequestHandler):
        def do_POST(self):
            body = self.rfile.read(int(self.headers["Content-Length"]))
            if self.headers["Content-Encoding"] == "gzip":
                body = gzip.decompress(body)
            server.received.append(f"{self.headers}{body.decode()}")
            self.send_response(200)
            self.send_header("Content-Length", "2")
            self.end_headers()
            self.wfile.write(b"{}")

        def log_message(self, *_):
            pass

    server = HTTPServer(("127.0.0.1", 0), Handler)
    server.received = []
    # By name: `127.0.0.1` is then only the caller's address.
    server.dsn = f"http://key@localhost:{server.server_port}/1"
    threading.Thread(target=server.serve_forever, daemon=True).start()
    yield server
    server.shutdown()
    server.server_close()


class Engine:
    """The engine as the image starts it, after `planted`, a line of Python that breaks it."""

    def __init__(self, arguments, dsn, planted):
        with socket.socket() as free:
            free.bind(("127.0.0.1", 0))
            self.port = free.getsockname()[1]
        start = ["-m", "engine"]
        if planted:
            start = ["-c", f"{planted}\nfrom engine.__main__ import main\nmain()"]
        self.process = subprocess.Popen(
            [sys.executable, *start, *arguments],
            env={
                **os.environ,
                "PYTHONPATH": str(SRC),
                "STATUS_PORT": str(self.port),
                "SENTRY_DSN": dsn,
                "GIT_SHA": "a-commit",
            },
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
        )

    def get(self, path, headers=None):
        request = urllib.request.Request(f"http://127.0.0.1:{self.port}{path}", headers=headers or {})
        try:
            with urllib.request.urlopen(request, timeout=PATIENCE) as answer:
                return answer.status, answer.read().decode()
        except urllib.error.HTTPError as answer:
            return answer.code, answer.read().decode()

    def wait_until_up(self):
        deadline = time.monotonic() + PATIENCE
        while time.monotonic() < deadline and self.process.poll() is None:
            try:
                self.get("/health")
                return
            except urllib.error.URLError:
                time.sleep(0.05)
        raise AssertionError(f"the engine did not start: {self.stop()}")

    def stop(self):
        """Its exit code and its logs."""
        self.process.terminate()
        return self.wait()

    def wait(self):
        logs = self.process.communicate(timeout=PATIENCE)[1]
        return self.process.returncode, logs


@pytest.fixture
def start(sentry):
    engines = []

    def start(command, planted=""):
        engines.append(Engine(command.split(), sentry.dsn, planted))
        return engines[-1]

    yield start
    for engine in engines:
        if engine.process.poll() is None:
            engine.process.kill()
            engine.process.communicate()
