# syntax=docker/dockerfile:1
# Two images from one file (same convention as Tractivity):
#   runner  the web app (Next.js standalone server), non-root, no package manager
#   tools   the same code with all dependencies, for one-shot jobs: migrate, seed, create-admin,
#           import-stores, purge, eval
ARG NODE_VERSION=24
FROM node:${NODE_VERSION}-bookworm-slim AS base
ENV NEXT_TELEMETRY_DISABLED=1
WORKDIR /app

FROM base AS deps
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --no-audit --no-fund

FROM deps AS build
COPY . .
# Copies the MediaPipe WASM from node_modules into public/vendor and verifies the model hash, then builds.
RUN npm run build

FROM base AS tools
ENV NODE_ENV=production
COPY --from=deps /app/node_modules ./node_modules
COPY package.json tsconfig.json drizzle.config.ts ./
COPY db ./db
COPY src ./src
COPY scripts ./scripts
COPY prompts ./prompts
COPY eval ./eval
# The seed stores a product image path only when the asset ships (D091).
COPY public/assets ./public/assets
USER node
CMD ["node_modules/.bin/tsx", "scripts/db-migrate.ts"]

FROM node:${NODE_VERSION}-bookworm-slim AS runner
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0 \
    KEEP_ALIVE_TIMEOUT=65000
WORKDIR /app
# The app runs with plain node; the bundled package managers are removed from the runtime image.
RUN rm -rf /usr/local/lib/node_modules /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack /opt/yarn*
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
COPY --from=build --chown=node:node /app/public ./public
COPY --from=build --chown=node:node /app/prompts ./prompts
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server.js"]
