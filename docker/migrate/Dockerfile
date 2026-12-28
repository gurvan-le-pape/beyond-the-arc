# Applies the migrations of apps/api to the database DATABASE_URL names, then the rights of
# the API and the engine (apps/api/prisma/deploy.sh), and exits. The only program that
# changes a table's shape: neither of them may.
FROM node:24.24.0-alpine@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f AS build
WORKDIR /app
COPY apps/api/package*.json apps/api/prisma/only-cli.sh ./
RUN ./only-cli.sh && npm install --prefer-offline --no-audit --progress=false

FROM node:24.24.0-alpine@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f
WORKDIR /app
# Prisma asks its maker for a newer version unless told not to.
ENV CHECKPOINT_DISABLE=1
COPY --from=build /app/node_modules ./node_modules
COPY apps/api/prisma.config.ts ./
COPY apps/api/prisma ./prisma
USER node
CMD ["prisma/deploy.sh"]
