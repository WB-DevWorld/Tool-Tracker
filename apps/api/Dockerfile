# syntax=docker/dockerfile:1
FROM node:24-alpine@sha256:0b019592717d952c939500c73f855a8441f7b6d0b9ad4b4cdcaf086c7de477c4 AS build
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
# Packages and our own code go into separate layers, so that a release adds only
# the code. Fixed file times, and no install dates of pnpm's own, keep the
# package layer the same between builds.
RUN rm -f node_modules/.modules.yaml node_modules/.pnpm-workspace-state-v1.json \
    && mkdir -p /out/packages/apps/api /out/code \
    && mv node_modules /out/packages/node_modules \
    && mv apps/api/node_modules /out/packages/apps/api/node_modules \
    && cp -a /app/. /out/code/ \
    && find /out -exec touch -h -d @0 {} +
# Keep Prisma CLI and its dependencies for the controlled one-off migration service.
FROM node:24-alpine@sha256:0b019592717d952c939500c73f855a8441f7b6d0b9ad4b4cdcaf086c7de477c4 AS runtime
# Patched Alpine packages (CVE-2026-124747) until the pinned base image includes them.
RUN apk upgrade --no-cache busybox busybox-binsh ssl_client \
    && apk add --no-cache openssl ca-certificates git \
    && rm -rf /usr/local/lib/node_modules/npm /opt/yarn-* \
    && rm -f /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/yarn /usr/local/bin/yarnpkg
ENV NODE_ENV=production PORT=3001
WORKDIR /app
COPY --from=build --chown=node:node /out/packages /app
COPY --from=build --chown=node:node /out/code /app
# Fail the image build if a dependency layout change reintroduces a lint binary.
RUN found="$(find /app -name tsgolint -o -name oxlint)" && { test -z "$found" || { echo "$found"; exit 1; }; }
USER node
WORKDIR /app/apps/api
EXPOSE 3001
CMD ["node", "dist/main.js"]
