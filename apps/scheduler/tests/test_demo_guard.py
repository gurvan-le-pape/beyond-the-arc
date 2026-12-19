"""The demo command does nothing where DEMO_ALLOWED is not true: everywhere but staging."""

import pytest

import demo


@pytest.mark.parametrize("value", [None, "", "false", "1"])
def test_refused_unless_allowed(monkeypatch, capsys, value):
    if value is None:
        monkeypatch.delenv("DEMO_ALLOWED", raising=False)
    else:
        monkeypatch.setenv("DEMO_ALLOWED", value)
    # Reaching the database would fail: there is none.
    monkeypatch.setattr(demo.connection, "initialize", lambda: pytest.fail("connected"))

    assert demo.main([]) == 2
    assert "Refused" in capsys.readouterr().err
