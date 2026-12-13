# Build from the repository root:  docker build -f apps/api/Dockerfile -t alarina-api .
FROM node:22-alpine AS base
RUN corepack enable
WORKDIR /repo

FROM base AS build
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/api/package.json apps/api/
COPY packages/shared/package.json packages/shared/
RUN pnpm install --frozen-lockfile --filter @alarina/api...
COPY packages/shared packages/shared
COPY apps/api apps/api
RUN pnpm --filter @alarina/shared build \
 && pnpm --filter @alarina/api prisma:generate \
 && pnpm --filter @alarina/api build \
 && pnpm deploy --filter @alarina/api --prod --legacy /out \
 && cp -r apps/api/dist apps/api/prisma /out/ \
 && cd /out && ./node_modules/.bin/prisma generate

FROM node:22-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /app
# ffmpeg: frames from chat videos for our own photo check (ADR 0058).
RUN apk add --no-cache ffmpeg && addgroup -S app && adduser -S app -G app
COPY --from=build --chown=app:app /out ./
USER app
EXPOSE 4000
# Migrations run as a separate release step (the "migrate" service, prisma/release.mjs).
CMD ["node", "dist/main.js"]
