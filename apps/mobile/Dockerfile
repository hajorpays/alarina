# The member app on the web: the Expo web build served by Caddy (see Caddyfile, docs/railway.md).
# Build from the repository root:
#   docker build -f apps/mobile/Dockerfile \
#     --build-arg EXPO_PUBLIC_API_URL=https://<this app's address> \
#     --build-arg EXPO_PUBLIC_WEB_URL=https://<the website's address> -t alarina-app .
# EXPO_PUBLIC_API_URL is this app's own address: /api is passed to the API from here.
FROM node:22-alpine AS build
RUN corepack enable
WORKDIR /repo
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/mobile/package.json apps/mobile/
COPY packages/shared/package.json packages/shared/
RUN pnpm install --frozen-lockfile --filter @alarina/mobile...
COPY packages/shared packages/shared
COPY apps/mobile apps/mobile
ARG EXPO_PUBLIC_API_URL
ARG EXPO_PUBLIC_WEB_URL
# Optional: once the app is published, phone browsers opening a shared link get these store buttons.
ARG EXPO_PUBLIC_APP_STORE_URL=""
ARG EXPO_PUBLIC_PLAY_STORE_URL=""
# Optional: crash reports and the anonymous usage funnel (ADR 0075). Public client keys; each stays
# off until set.
ARG EXPO_PUBLIC_SENTRY_DSN=""
ARG EXPO_PUBLIC_POSTHOG_KEY=""
ENV EXPO_PUBLIC_API_URL=$EXPO_PUBLIC_API_URL EXPO_PUBLIC_WEB_URL=$EXPO_PUBLIC_WEB_URL \
    EXPO_PUBLIC_APP_STORE_URL=$EXPO_PUBLIC_APP_STORE_URL EXPO_PUBLIC_PLAY_STORE_URL=$EXPO_PUBLIC_PLAY_STORE_URL \
    EXPO_PUBLIC_SENTRY_DSN=$EXPO_PUBLIC_SENTRY_DSN EXPO_PUBLIC_POSTHOG_KEY=$EXPO_PUBLIC_POSTHOG_KEY \
    NODE_ENV=production EXPO_NO_TELEMETRY=1 CI=1
RUN test -n "$EXPO_PUBLIC_API_URL" && test -n "$EXPO_PUBLIC_WEB_URL" \
 && pnpm --filter @alarina/shared build \
 && pnpm --filter @alarina/mobile build:web

FROM caddy:2-alpine AS runtime
COPY apps/mobile/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /repo/apps/mobile/dist /srv
# Railway sets PORT; API_UPSTREAM is the API's private address, e.g. http://api.railway.internal:4000
ENV PORT=8080
EXPOSE 8080
USER nobody
CMD ["caddy", "run", "--config", "/etc/caddy/Caddyfile", "--adapter", "caddyfile"]
