FROM node:24.24.0-alpine@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f AS build
WORKDIR /app
COPY apps/web/package*.json ./
RUN npm ci --prefer-offline --no-audit --progress=false
COPY apps/web ./
# The commit, for Sentry's reports. It also keeps each commit's build apart in the layer
# cache, which ignores the secret: main never reuses a pull request's, whose source maps
# were not uploaded.
ARG GIT_SHA=dev
# A secret and never an ARG, which would stay in the pushed image. Without it nothing is
# uploaded. CI=true makes Sentry's build step print what it uploads.
RUN --mount=type=secret,id=sentry_auth_token \
    CI=true GIT_SHA="$GIT_SHA" SENTRY_AUTH_TOKEN="$(cat /run/secrets/sentry_auth_token 2>/dev/null || true)" \
    npm run build

FROM node:24.24.0-alpine@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f
WORKDIR /app
ENV NODE_ENV=production
# Next listens on localhost only unless told otherwise.
ENV HOSTNAME=0.0.0.0
ENV PORT=3000
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
USER node
EXPOSE 3000
# The commit /version.json answers with. Last, so it invalidates no cached layer.
ARG GIT_SHA=dev
ENV GIT_SHA=$GIT_SHA
CMD ["node", "server.js"]
