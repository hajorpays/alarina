# Build from the repository root:  docker build -f apps/web/Dockerfile -t alarina-web .
FROM node:22-alpine AS base
RUN corepack enable
WORKDIR /repo

FROM base AS build
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
RUN pnpm install --frozen-lockfile --filter @alarina/web...
COPY packages/shared packages/shared
COPY apps/web apps/web
ENV NEXT_TELEMETRY_DISABLED=1 NEXT_OUTPUT=standalone
ARG API_ORIGIN=http://api:4000
ENV API_ORIGIN=$API_ORIGIN
# Public settings are fixed into the build (Railway passes service variables as build args).
ARG NEXT_PUBLIC_MEMBER_APP_URL=
ARG NEXT_PUBLIC_ENV_LABEL=
ARG NEXT_PUBLIC_APP_STORE_URL=
ARG NEXT_PUBLIC_PLAY_STORE_URL=
ENV NEXT_PUBLIC_MEMBER_APP_URL=$NEXT_PUBLIC_MEMBER_APP_URL NEXT_PUBLIC_ENV_LABEL=$NEXT_PUBLIC_ENV_LABEL \
    NEXT_PUBLIC_APP_STORE_URL=$NEXT_PUBLIC_APP_STORE_URL NEXT_PUBLIC_PLAY_STORE_URL=$NEXT_PUBLIC_PLAY_STORE_URL
RUN pnpm --filter @alarina/shared build && pnpm --filter @alarina/web build

FROM node:22-alpine AS runtime
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
WORKDIR /app
RUN addgroup -S app && adduser -S app -G app
COPY --from=build --chown=app:app /repo/apps/web/.next/standalone ./
COPY --from=build --chown=app:app /repo/apps/web/.next/static ./apps/web/.next/static
COPY --from=build --chown=app:app /repo/apps/web/public ./apps/web/public
USER app
EXPOSE 3000
# API_ORIGIN must be set at build time for rewrites (next.config.ts) — see docs/deployment.md
CMD ["node", "apps/web/server.js"]
