# Build from the repository root:  docker build -f apps/admin/Dockerfile -t alarina-admin .
FROM node:22-alpine AS base
RUN corepack enable
WORKDIR /repo

FROM base AS build
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/admin/package.json apps/admin/
COPY packages/shared/package.json packages/shared/
RUN pnpm install --frozen-lockfile --filter @alarina/admin...
COPY packages/shared packages/shared
COPY apps/admin apps/admin
ENV NEXT_TELEMETRY_DISABLED=1 NEXT_OUTPUT=standalone
ARG API_ORIGIN=http://api:4000
ENV API_ORIGIN=$API_ORIGIN
ARG NEXT_PUBLIC_ENV_LABEL=
ENV NEXT_PUBLIC_ENV_LABEL=$NEXT_PUBLIC_ENV_LABEL
ARG NEXT_PUBLIC_MEMBER_APP_URL=
ENV NEXT_PUBLIC_MEMBER_APP_URL=$NEXT_PUBLIC_MEMBER_APP_URL
RUN pnpm --filter @alarina/shared build && pnpm --filter @alarina/admin build

FROM node:22-alpine AS runtime
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3001 HOSTNAME=0.0.0.0
WORKDIR /app
RUN addgroup -S app && adduser -S app -G app
COPY --from=build --chown=app:app /repo/apps/admin/.next/standalone ./
COPY --from=build --chown=app:app /repo/apps/admin/.next/static ./apps/admin/.next/static
COPY --from=build --chown=app:app /repo/apps/admin/public ./apps/admin/public
USER app
EXPOSE 3001
# API_ORIGIN must be set at build time for rewrites (next.config.ts) — see docs/deployment.md
CMD ["node", "apps/admin/server.js"]
