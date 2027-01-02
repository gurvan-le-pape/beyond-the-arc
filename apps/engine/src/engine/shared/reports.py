"""What the engine sends to Sentry: an uncaught exception, and every line logged as an error."""

import logging
import os

import sentry_sdk
from sentry_sdk.integrations.logging import LoggingIntegration
from sentry_sdk.utils import BadDsn

logger = logging.getLogger(__name__)

OFF = {"mode": "off"}
# No personal data. Sentry collects every category left out, so each is named, and a test
# fails when an update adds one.
DATA_COLLECTION = {
    "user_info": False,
    "cookies": OFF,
    "http_headers": {"request": OFF},
    "http_bodies": [],
    "url_query_params": OFF,
    "graphql": {"document": False, "variables": False},
    "gen_ai": {"inputs": False, "outputs": False},
    "mcp": {"inputs": False, "outputs": False},
    "database_query_data": False,
    "queues": False,
    "stack_frame_variables": False,
    "frame_context_lines": 5,
}


def start() -> None:
    dsn = os.environ.get("SENTRY_DSN")
    if not dsn:
        logger.warning("Without SENTRY_DSN, no fault is reported.")
    try:
        _start(dsn)
    except BadDsn:
        # Matches are played without reports rather than not at all.
        logger.error("SENTRY_DSN is not an address of Sentry: nothing will be reported.")


def _start(dsn: str | None) -> None:
    sentry_sdk.init(
        # Without it nothing is sent.
        dsn=dsn,
        # Sentry's own default is "production", also on a developer's machine.
        environment=os.environ.get("SENTRY_ENVIRONMENT", "development"),
        release=os.environ.get("GIT_SHA"),
        # Only the libraries named here are watched, not every one Sentry finds installed.
        auto_enabling_integrations=False,
        integrations=[LoggingIntegration(level=None, event_level=logging.ERROR)],
        data_collection=DATA_COLLECTION,
    )
