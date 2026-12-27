FROM python:3.14.11-slim@sha256:6d1ef73b35eb9aa9e2e268517bc82e2e8ec7a74dbac397b46c70b020331084d0
RUN groupadd --system --gid 999 engine && useradd --system --uid 999 --gid engine engine
WORKDIR /app
COPY apps/engine/requirements.txt ./
RUN pip install --no-cache-dir --root-user-action=ignore -r requirements.txt
COPY apps/engine/src ./
ENV TZ=UTC PYTHONUNBUFFERED=1
USER engine
EXPOSE 9100
# The commit /health answers with, and Sentry's release. Last, so it invalidates no cached
# layer.
ARG GIT_SHA=dev
ENV GIT_SHA=$GIT_SHA
ENTRYPOINT ["python", "-m", "engine"]
CMD ["match"]
