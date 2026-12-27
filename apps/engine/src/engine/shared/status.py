"""What the engine tells the cluster: `/health` for its probes, `/metrics` for Prometheus."""

import json
import logging
import os
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from prometheus_client import CONTENT_TYPE_LATEST, generate_latest

logger = logging.getLogger(__name__)

PORT = 9100


class Status(ThreadingHTTPServer):
    """Healthy while `beat` was called less than `silent_after` seconds ago.

    It answers from threads of its own, so a loop that hangs is seen: the answers go on
    and turn to 503.
    """

    daemon_threads = True

    def __init__(self, silent_after: float) -> None:
        super().__init__(("", int(os.environ.get("STATUS_PORT", PORT))), _Handler)
        self._silent_after = silent_after
        self.beat()

    def __enter__(self) -> Status:
        threading.Thread(target=self.serve_forever, name="status", daemon=True).start()
        return self

    def __exit__(self, *_) -> None:
        self.shutdown()
        self.server_close()

    def beat(self) -> None:
        self._last_beat = time.monotonic()

    def healthy(self) -> bool:
        return time.monotonic() - self._last_beat < self._silent_after

    def handle_error(self, request, client_address) -> None:
        # The base class prints the caller's address. A caller that left is no fault.
        if not isinstance(sys.exception(), ConnectionError):
            logger.exception("The status server failed to answer.")


class _Handler(BaseHTTPRequestHandler):
    server: Status
    # Seconds given to a caller that says nothing.
    timeout = 10

    def do_GET(self) -> None:
        if self.path == "/health":
            healthy = self.server.healthy()
            body = {"status": "up" if healthy else "down", "commit": os.environ.get("GIT_SHA")}
            self._answer(200 if healthy else 503, "application/json", json.dumps(body).encode())
        elif self.path == "/metrics":
            self._answer(200, CONTENT_TYPE_LATEST, generate_latest())
        else:
            self._answer(404, "text/plain", b"Not found\n")

    def _answer(self, status: int, content_type: str, body: bytes) -> None:
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *_) -> None:
        """No line per request: the base class writes the caller's address."""
