"""The commands, started as the image starts them."""

import json
import re
import time

import pytest
import sentry_sdk

from engine.shared import reports


def test_match_says_it_is_up_and_stops_when_asked(start, sentry):
    engine = start("match")
    engine.wait_until_up()

    status, body = engine.get("/health")
    assert (status, json.loads(body)) == (200, {"status": "up", "commit": "a-commit"})
    status, body = engine.get("/metrics")
    assert status == 200
    assert "python_info" in body
    # Given no database, it says nothing of the matches: a zero would say that all is well.
    assert "engine_playing 0.0" in body
    assert "engine_behind_seconds" not in body
    assert "engine_live_matches" not in body
    assert engine.get("/anything")[0] == 404

    code, logs = engine.stop()
    assert code == 0
    assert "Match: stopped." in logs
    assert sentry.received == []


# Healthy for 0.6 s after a beat, and a beat every 0.1 s.
FAST = "from engine.match import command\ncommand.TICK_SECONDS = 0.1\n"


def test_a_loop_that_turns_stays_healthy(start):
    engine = start("match", FAST)
    engine.wait_until_up()
    time.sleep(1.5)

    assert engine.get("/health")[0] == 200


def test_a_loop_that_hangs_is_not_healthy(start):
    engine = start(
        "match",
        FAST + "import signal, time\n"
        "signal.sigtimedwait = lambda *_: time.sleep(60)",
    )
    engine.wait_until_up()
    time.sleep(1.5)

    status, body = engine.get("/health")
    assert (status, json.loads(body)["status"]) == (503, "down")


def test_without_its_database_it_is_not_healthy_and_says_so_once(start, sentry):
    # Nothing listens there.
    address = "postgres://bta_engine:secret-word@127.0.0.1:1/none"
    engine = start("match", FAST + f"import os\nos.environ['DATABASE_URL'] = '{address}'")
    engine.wait_until_up()
    time.sleep(1.5)

    assert engine.get("/health")[0] == 503
    code, logs = engine.stop()
    assert code == 0
    assert logs.count("still no lasting connection") > 1
    assert len(sentry.received) == 1
    assert "secret-word" not in logs + sentry.received[0]


def test_a_stop_asked_during_the_start_is_not_lost(start):
    engine = start(
        "match",
        "import os, signal\n"
        "from engine.shared import reports\n"
        "begin = reports.start\n"
        "reports.start = lambda: (begin(), os.kill(os.getpid(), signal.SIGTERM))",
    )
    code, logs = engine.wait()

    assert code == 0
    assert "Match: stopped." in logs


def test_a_wrong_sentry_address_does_not_stop_the_engine(start):
    engine = start("match", "import os\nos.environ['SENTRY_DSN'] = 'not-an-address'")
    engine.wait_until_up()
    code, logs = engine.stop()

    assert code == 0
    assert "nothing will be reported" in logs


def test_a_caller_that_leaves_is_no_fault(start, sentry):
    engine = start(
        "match",
        "from engine.shared import status\n"
        "def gone():\n"
        "    raise ConnectionResetError\n"
        "status.generate_latest = gone",
    )
    engine.wait_until_up()
    with pytest.raises(OSError):
        engine.get("/metrics")
    engine.stop()

    assert sentry.received == []


@pytest.mark.parametrize(
    ("command", "said"),
    [
        ("season", "required: year"),
        ("season 26", "'26' is not a year"),
        ("season 20266", "'20266' is not a year"),
        ("season 2026 --committees 22,", "'22,' is not a list"),
    ],
)
def test_a_season_asked_wrongly_is_refused(start, sentry, command, said):
    code, logs = start(command).wait()

    assert code == 2
    assert said in logs
    assert sentry.received == []


def test_a_season_stops_when_asked(start, sentry):
    engine = start(
        "season 2026",
        "import time\n"
        "from engine.season import command\n"
        "command.run = lambda *_, **__: (print('at work', flush=True), time.sleep(60))",
    )
    assert engine.process.stdout.readline() == "at work\n"
    code, logs = engine.stop()

    assert code == 1
    assert "Season: stopped." in logs
    assert sentry.received == []


def test_a_season_that_fails_is_reported(start, sentry):
    # Nothing listens there.
    engine = start(
        "season 2026",
        "import os\nos.environ['DATABASE_URL'] = 'postgres://bta_engine:secret-word@127.0.0.1:1/none'",
    )
    code, logs = engine.wait()

    assert code == 1
    assert len(sentry.received) == 1
    assert "connection failed" in sentry.received[0]
    assert "secret-word" not in logs + sentry.received[0]


def test_a_failed_start_is_reported(start, sentry):
    running = start("match")
    running.wait_until_up()
    # The same port, already taken.
    second = start("match", f"import os\nos.environ['STATUS_PORT'] = '{running.port}'")
    code, _ = second.wait()

    assert code == 1
    assert len(sentry.received) == 1
    assert "Address already in use" in sentry.received[0]
    assert '"release":"a-commit"' in sentry.received[0]
    assert '"environment":"development"' in sentry.received[0]


def test_in_production_a_fault_of_the_matches_is_reported_once(start, sentry):
    engine = start(
        "match",
        "import os\n"
        "os.environ |= {'SENTRY_ENVIRONMENT': 'production', 'DATABASE_URL': 'not-asked'}\n"
        "from engine.match import command\n"
        "def broken(_):\n"
        "    raise ValueError('planted fault')\n"
        "command._take_turns = broken",
    )
    code, _ = engine.wait()

    assert code == 1
    assert len(sentry.received) == 1
    for text in ("planted fault", '"environment":"production"', '"release":"a-commit"'):
        assert text in sentry.received[0]


def test_it_says_that_without_an_address_no_fault_is_reported(start):
    engine = start("match", "import os\ndel os.environ['SENTRY_DSN']")
    engine.wait_until_up()
    code, logs = engine.stop()

    assert code == 0
    assert "Without SENTRY_DSN, no fault is reported." in logs


def test_a_fault_is_reported_without_anything_about_the_caller(start, sentry):
    engine = start(
        "match",
        "from engine.shared import status\n"
        "def broken():\n"
        "    kept = 'secret-variable'\n"
        "    raise ValueError('planted fault')\n"
        "status.generate_latest = broken",
    )
    engine.wait_until_up()
    try:
        engine.get(
            "/metrics",
            {
                "CF-Connecting-IP": "203.0.113.7",
                "X-Forwarded-For": "203.0.113.7",
                "Cookie": "theme=secret-cookie",
                "User-Agent": "secret-agent",
                "Sentry-Trace": "0123456789abcdef0123456789abcdef-0123456789abcdef-1",
                "Baggage": "sentry-release=secret-baggage",
            },
        )
    except OSError:
        pass  # The answer never came.
    assert engine.get("/health")[0] == 200
    code, logs = engine.stop()

    assert code == 0
    assert len(sentry.received) == 1
    assert "planted fault" in sentry.received[0]
    assert "planted fault" in logs
    for text in (logs, *sentry.received):
        assert not re.search(r"secret-|203\.0\.113\.7|127\.0\.0\.1|0123456789abcdef", text)


def test_every_category_sentry_collects_is_named(monkeypatch):
    monkeypatch.delenv("SENTRY_DSN", raising=False)
    reports.start()

    assert sentry_sdk.get_client().options["data_collection"] == reports.DATA_COLLECTION
