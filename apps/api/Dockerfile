# syntax=docker/dockerfile:1
FROM node:24-alpine@sha256:0b019592717d952c939500c73f855a8441f7b6d0b9ad4b4cdcaf086c7de477c4 AS build
WORKDIR /app
RUN npm install --global pnpm@11.5.3
RUN apk add --no-cache openssl ca-certificates git
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
RUN pnpm install --frozen-lockfile
COPY apps/api apps/api
COPY deploy/scripts/github-compose-policy.mjs deploy/scripts/verify-checkout.mjs deploy/scripts/
RUN pnpm prisma:generate && pnpm build:api
# Lint runs in CI. Remove its packages and pnpm links in the build stage so
# native lint binaries never enter a runtime layer, even in the migration image.
RUN rm -rf node_modules/.pnpm/oxlint@* node_modules/.pnpm/oxlint-tsgolint@* \
        node_modules/.pnpm/@oxlint+* node_modules/.pnpm/@oxlint-tsgolint+* \
        node_modules/.pnpm/node_modules/@oxlint node_modules/.pnpm/node_modules/@oxlint-tsgolint \
        node_modules/.pnpm/node_modules/oxlint node_modules/.pnpm/node_modules/oxlint-tsgolint \
        apps/api/node_modules/oxlint apps/api/node_modules/oxlint-tsgolint \
        apps/api/node_modules/.bin/oxlint apps/api/node_modules/.bin/tsgolint
# Keep Prisma CLI and its dependencies for the controlled one-off migration service.
FROM node:24-alpine@sha256:0b019592717d952c939500c73f855a8441f7b6d0b9ad4b4cdcaf086c7de477c4 AS runtime
RUN apk add --no-cache openssl ca-certificates git \
    && rm -rf /usr/local/lib/node_modules/npm /opt/yarn-* \
    && rm -f /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/yarn /usr/local/bin/yarnpkg
ENV NODE_ENV=production PORT=3001
WORKDIR /app
COPY --from=build --chown=node:node /app /app
# Fail the image build if a dependency layout change reintroduces a lint binary.
RUN found="$(find /app -name tsgolint -o -name oxlint)" && test -z "$found"
USER node
WORKDIR /app/apps/api
EXPOSE 3001
CMD ["node", "dist/main.js"]
