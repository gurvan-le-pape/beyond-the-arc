FROM node:24.24.0-alpine@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f AS build
WORKDIR /app
COPY apps/api/package*.json ./
RUN npm ci --prefer-offline --no-audit --progress=false
COPY apps/api ./
RUN npm run build && npm prune --omit=dev --no-audit

FROM node:24.24.0-alpine@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
USER node
EXPOSE 4000
# The commit /api/health/live answers with, and Sentry's release. Last, so it invalidates
# no cached layer.
ARG GIT_SHA=dev
ENV GIT_SHA=$GIT_SHA
# The source maps ship in the image: errors name lines of TypeScript, in the logs and in
# Sentry, with nothing to upload.
CMD ["node", "--enable-source-maps", "dist/main.js"]
