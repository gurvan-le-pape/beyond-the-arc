FROM python:3.14-slim

RUN groupadd -r appuser && useradd -r -g appuser appuser

WORKDIR /app

# The manifest before the code, so that a code change does not reinstall the dependencies.
COPY ./src/backend/db/python/requirements.txt /app/db/python/requirements.txt
RUN pip install --no-cache-dir -r /app/db/python/requirements.txt
COPY ./src/backend/db/python /app/db/python

# Every container runs on UTC. Date logic must not depend on where the
# host happens to be — see .claude/rules/dates-and-timezones.md.
ENV TZ=UTC

# Package imports resolve from the python root.
ENV PYTHONPATH=/app/db/python

# This container holds DATABASE_URL and is one of only two with write access to
# the database, so it must not run as uid 0. It only reads /app, writes to
# Postgres and logs to stdout.
USER appuser

# The long-running scheduler: season setup and match generation.
CMD ["python", "/app/db/python/run_scheduler.py"]
