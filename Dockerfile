# syntax=docker/dockerfile:1.7

# ==============================================================================
# StudyLens — Multi-Stage Production Dockerfile
# Targets Node 22 (Debian Bookworm slim) with Next.js standalone output,
# Prisma SQLite migrations + idempotent seeding on container boot, non-root user,
# persistent /data volume, and built-in /api/health check.
# ==============================================================================

FROM node:22-bookworm-slim AS base
ENV NEXT_TELEMETRY_DISABLED=1
RUN apt-get update -y \
  && apt-get install -y --no-install-recommends ca-certificates openssl curl \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /app

# ------------------------------------------------------------------------------
# Stage 1: Install dependencies & generate Prisma Client
# ------------------------------------------------------------------------------
FROM base AS deps
COPY package.json package-lock.json ./
COPY prisma ./prisma
RUN npm ci --legacy-peer-deps

# ------------------------------------------------------------------------------
# Stage 2: Build Next.js standalone bundle
# ------------------------------------------------------------------------------
FROM base AS builder
ENV NODE_ENV=production
ENV BUILD_STANDALONE=true
# Dummy build-time values (never shipped; overridden at runtime)
ENV DATABASE_URL="file:/tmp/build.db"
ENV AUTH_SECRET="build-time-placeholder-secret-replace-at-runtime"

COPY --from=deps /app/node_modules ./node_modules
COPY . .

RUN npx prisma generate \
  && npm run build \
  && rm -f .next/standalone/.env .next/standalone/.env.production

# ------------------------------------------------------------------------------
# Stage 3: Minimal production runtime
# ------------------------------------------------------------------------------
FROM base AS runner
ENV NODE_ENV=production
ENV PORT=3000
ENV HOSTNAME=0.0.0.0
ENV DATABASE_URL="file:/data/studylens.db"
ENV UPLOAD_STORAGE_DIR="/data/uploads"
ENV OUTPUTS_STORAGE_DIR="/data/outputs"
ENV LOG_FORMAT="json"
ENV LOG_LEVEL="info"

RUN groupadd --system --gid 1001 nodejs \
  && useradd --system --uid 1001 --gid nodejs nextjs \
  && mkdir -p /data/uploads /data/outputs /app/storage/uploads \
  && chown -R nextjs:nodejs /data /app

# Copy Next.js standalone server & static assets
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static
COPY --from=builder --chown=nextjs:nodejs /app/public ./public

# Copy Prisma schema, migrations, seed script, and bundled sample documents
COPY --from=builder --chown=nextjs:nodejs /app/prisma ./prisma
COPY --from=builder --chown=nextjs:nodejs /app/samples ./samples
COPY --from=builder --chown=nextjs:nodejs /app/scripts/generate-samples.mjs ./scripts/generate-samples.mjs

# Copy Prisma CLI + engines so entrypoint can run `migrate deploy` & `seed.mjs` offline
COPY --from=deps --chown=nextjs:nodejs /app/node_modules/prisma ./node_modules/prisma
COPY --from=deps --chown=nextjs:nodejs /app/node_modules/@prisma ./node_modules/@prisma

# Copy entrypoint script
COPY --chown=nextjs:nodejs docker/entrypoint.sh ./docker/entrypoint.sh
RUN chmod +x ./docker/entrypoint.sh

USER nextjs

EXPOSE 3000

VOLUME ["/data"]

HEALTHCHECK --interval=30s --timeout=5s --start-period=25s --retries=3 \
  CMD curl -fsS http://127.0.0.1:3000/api/health > /dev/null || exit 1

ENTRYPOINT ["./docker/entrypoint.sh"]
