# One Dockerfile, two images: `--target api` (NestJS) and `--target web` (Caddy serving the PWA, proxying /api).
ARG NODE_IMAGE=node:24-bookworm-slim
ARG CADDY_IMAGE=caddy:2.10-alpine

FROM ${NODE_IMAGE} AS base
# Servers in Iran can't reach Docker Hub or always reach npmjs: pass mirrors as build args (see DEPLOY.md).
ARG NPM_REGISTRY=https://registry.npmjs.org/
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH CI=true COREPACK_NPM_REGISTRY=${NPM_REGISTRY} npm_config_registry=${NPM_REGISTRY}
RUN corepack enable && corepack prepare pnpm@11.17.0 --activate
WORKDIR /repo

# ---- dependencies (cached until a manifest or the lockfile changes) ----
FROM base AS deps
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm install --frozen-lockfile

# ---- build everything ----
FROM deps AS build
COPY tsconfig.base.json ./
COPY packages/shared packages/shared
COPY apps/api apps/api
COPY apps/web apps/web
RUN pnpm --filter @seko/shared build && pnpm --filter api build && pnpm --filter web build

# ---- production-only node_modules for the API (plus its workspace dependency) ----
FROM base AS api-deps
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/api/package.json apps/api/
COPY packages/shared/package.json packages/shared/
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm install --frozen-lockfile --prod --filter api...

# ---- API runtime ----
FROM ${NODE_IMAGE} AS api
ENV NODE_ENV=production PORT=3000 UPLOAD_DIR=/data/uploads
WORKDIR /repo
COPY --from=api-deps /repo/node_modules node_modules
COPY --from=api-deps /repo/apps/api/node_modules apps/api/node_modules
COPY --from=api-deps /repo/packages/shared/node_modules packages/shared/node_modules
COPY --from=build /repo/packages/shared/package.json packages/shared/
COPY --from=build /repo/packages/shared/dist packages/shared/dist
COPY --from=build /repo/apps/api/package.json apps/api/
COPY --from=build /repo/apps/api/dist apps/api/dist
RUN mkdir -p /data/uploads && chown -R node:node /data
USER node
WORKDIR /repo/apps/api
EXPOSE 3000
# /health answers 200 with {mongo, redis}; healthy only when both are up.
HEALTHCHECK --interval=15s --timeout=5s --start-period=30s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/v1/health').then(r=>r.json()).then(b=>process.exit(b.mongo==='up'&&b.redis==='up'?0:1)).catch(()=>process.exit(1))"
CMD ["node", "dist/main.js"]

# ---- web: Caddy with the built PWA ----
FROM ${CADDY_IMAGE} AS web
COPY deploy/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /repo/apps/web/dist /srv
