"""What `season` asks Cloudflare, against a server of the test's own."""

import json
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer

import pytest

from engine.season import cloudflare


@pytest.fixture
def answers(monkeypatch):
    """What the server answers, (status, body), and in `asked` what it was sent."""

    class Handler(BaseHTTPRequestHandler):
        def do_POST(self):
            body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
            server.asked.append((self.path, self.headers["Authorization"], body))
            status, answer, *longer = server.answer
            if status is None:
                self.wfile.write(answer)
                return
            self.send_response(status)
            self.send_header("Content-Length", str(*longer or [len(answer)]))
            self.end_headers()
            self.wfile.write(answer)

        def log_message(self, *_):
            pass

    server = HTTPServer(("127.0.0.1", 0), Handler)
    server.asked = []
    server.answer = (200, b'{"success": true}')
    threading.Thread(target=server.serve_forever, daemon=True).start()
    monkeypatch.setattr(cloudflare, "ZONES", f"http://127.0.0.1:{server.server_port}/zones")
    for name, value in zip(cloudflare.SETTINGS, ("staging.example", "a-zone", "a-token\n"), strict=True):
        monkeypatch.setenv(name, value)
    yield server
    server.shutdown()
    server.server_close()


def test_it_empties_the_address_of_the_site_and_nothing_else(answers):
    assert cloudflare.empty() == "staging.example"
    assert answers.asked == [
        ("/zones/a-zone/purge_cache", "Bearer a-token", {"hosts": ["staging.example"]})
    ]


@pytest.mark.parametrize(
    ("answer", "said"),
    [
        ((403, b'{"success": false}'), "403"),
        ((200, b'{"success": false}'), "did not"),
        ((200, b"<html>"), "JSONDecodeError"),
        ((200, b"{}"), "KeyError"),
        ((200, b"[]"), "TypeError"),
        ((200, b'{"success": true}', 99), "IncompleteRead"),
        ((None, b"garbage\r\n"), "BadStatusLine"),
    ],
)
def test_anything_but_a_yes_is_a_failure(answers, answer, said):
    answers.answer = answer
    with pytest.raises(cloudflare.NotEmptied, match=said) as failure:
        cloudflare.empty()
    assert "a-token" not in str(failure.value)


def test_no_answer_is_a_failure(answers, monkeypatch):
    monkeypatch.setattr(cloudflare, "ZONES", "http://127.0.0.1:1")
    with pytest.raises(cloudflare.NotEmptied, match="refused"):
        cloudflare.empty()


def test_a_token_cut_by_a_line_break_is_refused_and_not_repeated(answers, monkeypatch):
    monkeypatch.setenv("CLOUDFLARE_PURGE_TOKEN", "a-to\nken")
    with pytest.raises(cloudflare.NotEmptied, match="^CLOUDFLARE_PURGE_TOKEN not set, or with a space inside$"):
        cloudflare.empty()
    assert answers.asked == []


@pytest.mark.parametrize("name", cloudflare.SETTINGS)
def test_half_set_is_a_failure_and_not_set_is_no_cloudflare(answers, monkeypatch, name):
    monkeypatch.delenv(name)
    with pytest.raises(cloudflare.NotEmptied, match=f"{name} not set"):
        cloudflare.empty()
    for other in cloudflare.SETTINGS:
        monkeypatch.delenv(other, raising=False)
    assert cloudflare.empty() is None
    assert answers.asked == []
