FROM python:3.14-slim

RUN groupadd -r appuser && useradd -r -g appuser appuser

WORKDIR /app

# The manifest before the code, so that a code change does not reinstall the dependencies.
COPY ./apps/scheduler/requirements.txt /app/requirements.txt
RUN pip install --no-cache-dir -r /app/requirements.txt
COPY ./apps/scheduler /app

# See docs/boundary.md, "The competition time zone".
ENV TZ=UTC

# Package imports resolve from the python root.
ENV PYTHONPATH=/app

# This container holds DATABASE_URL and is one of only two with write access to
# the database, so it must not run as uid 0. It only reads /app, writes to
# Postgres and logs to stdout.
USER appuser

# The long-running scheduler: season setup and match generation.
CMD ["python", "/app/run_scheduler.py"]
