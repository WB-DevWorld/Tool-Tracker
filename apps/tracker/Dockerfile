# syntax=docker/dockerfile:1
FROM node:24-alpine@sha256:0b019592717d952c939500c73f855a8441f7b6d0b9ad4b4cdcaf086c7de477c4 AS build
WORKDIR /app
RUN npm install --global pnpm@11.5.3
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
COPY apps/tracker/package.json apps/tracker/package.json
RUN pnpm install --frozen-lockfile --filter tracker
COPY apps/tracker apps/tracker
ENV NEXT_TELEMETRY_DISABLED=1
ARG NEXT_PUBLIC_TRACKER_STORE=browser
ENV NEXT_PUBLIC_TRACKER_STORE=$NEXT_PUBLIC_TRACKER_STORE
RUN pnpm --filter tracker run build
FROM node:24-alpine@sha256:0b019592717d952c939500c73f855a8441f7b6d0b9ad4b4cdcaf086c7de477c4 AS runtime
# Patched Alpine packages (CVE-2026-124747) until the pinned base image includes them.
RUN apk upgrade --no-cache busybox busybox-binsh ssl_client \
    && rm -rf /usr/local/lib/node_modules/npm /opt/yarn-* \
    && rm -f /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/yarn /usr/local/bin/yarnpkg
WORKDIR /app
ENV NODE_ENV=production PORT=3000 HOST=0.0.0.0
# The runtime needs no packages: a static export plus a dependency-free server.
COPY --from=build --chown=node:node /app/apps/tracker/out ./out
COPY --from=build --chown=node:node /app/apps/tracker/scripts/serve.mjs /app/apps/tracker/scripts/preview.mjs ./scripts/
USER node
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=5s --retries=6 CMD ["node", "-e", "fetch('http://127.0.0.1:3000/healthz').then(r=>{if(!r.ok)process.exit(1)}).catch(()=>process.exit(1))"]
CMD ["node", "scripts/serve.mjs"]
