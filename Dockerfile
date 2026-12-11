# OKRStrategy: a small production image built from Next.js standalone output.
# See README.md, "Running with Docker".

FROM node:24-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

FROM node:24-alpine AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# The repository may have no public folder; the image expects one.
RUN mkdir -p public
# Build-time placeholders only; the real values are given when the container starts.
RUN BETTER_AUTH_SECRET=build-only-placeholder BETTER_AUTH_URL=http://localhost:3000 npm run build

FROM node:24-alpine AS run
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0
RUN addgroup -S app && adduser -S app -G app
COPY --from=build /app/public ./public
COPY --from=build --chown=app:app /app/.next/standalone ./
COPY --from=build --chown=app:app /app/.next/static ./.next/static
# Migrations run when the server starts.
COPY --from=build /app/drizzle ./drizzle
# Used by the built-in database when DATABASE_URL is empty; mount a volume here.
RUN mkdir -p /app/data && chown app:app /app/data
USER app
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=5s --start-period=30s --retries=6 \
  CMD wget -qO- http://127.0.0.1:3000/api/health || exit 1
CMD ["node", "server.js"]
