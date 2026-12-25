# syntax=docker/dockerfile:1
FROM node:26-alpine@sha256:5f34ae846dc28d3666d2929d94301a3cf79ca946c36f467525ee869dfb171e33 AS build
WORKDIR /app
RUN npm install --global pnpm@11.5.3
RUN apk add --no-cache openssl ca-certificates git
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
# Only the API and the root's Prisma CLI: the old web app's packages made the
# image about 500 MB larger, and nothing here runs them.
RUN pnpm install --frozen-lockfile --filter . --filter api
COPY apps/api apps/api
COPY deploy/scripts/github-compose-policy.mjs deploy/scripts/verify-checkout.mjs deploy/scripts/
RUN pnpm prisma:generate && pnpm build:api
# Lint runs in CI. Remove its packages and pnpm links in the build stage so
# native lint binaries never enter a runtime layer, even in the migration image.
RUN find node_modules apps/api/node_modules \
        \( -name 'oxlint' -o -name 'oxlint-tsgolint' -o -name 'tsgolint' \
        -o -name '@oxlint' -o -name '@oxlint-tsgolint' \
        -o -name 'oxlint@*' -o -name 'oxlint-tsgolint@*' \
        -o -name '@oxlint+*' -o -name '@oxlint-tsgolint+*' \) \
        -prune -print -exec rm -rf '{}' +
# Keep Prisma CLI and its dependencies for the controlled one-off migration service.
FROM node:26-alpine@sha256:5f34ae846dc28d3666d2929d94301a3cf79ca946c36f467525ee869dfb171e33 AS runtime
# Patched Alpine packages (CVE-2026-124747) until the pinned base image includes them.
RUN apk upgrade --no-cache busybox busybox-binsh ssl_client \
    && apk add --no-cache openssl ca-certificates git \
    && rm -rf /usr/local/lib/node_modules/npm /opt/yarn-* \
    && rm -f /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/yarn /usr/local/bin/yarnpkg
ENV NODE_ENV=production PORT=3001
WORKDIR /app
COPY --from=build --chown=node:node /app /app
# Fail the image build if a dependency layout change reintroduces a lint binary.
RUN found="$(find /app -name tsgolint -o -name oxlint)" && { test -z "$found" || { echo "$found"; exit 1; }; }
USER node
WORKDIR /app/apps/api
EXPOSE 3001
CMD ["node", "dist/main.js"]
