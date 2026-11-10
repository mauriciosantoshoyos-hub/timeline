FROM docker.io/library/node:26.7.0-bookworm-slim AS base
WORKDIR /app
RUN npm install --global pnpm@10.34.9

FROM base AS build
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile --ignore-scripts
COPY tsconfig.json vite.config.ts ./
COPY src ./src
COPY static ./static
RUN pnpm build

FROM base AS production-dependencies
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --prod --frozen-lockfile --ignore-scripts

FROM docker.io/library/node:26.7.0-bookworm-slim AS runtime
WORKDIR /app
# Everything the app stores (database, uploads, backups, session secret) lives in
# /data. Mount a host folder or named volume there to keep it.
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3000 \
    BODY_SIZE_LIMIT=32M \
    AUTH_MODE=required \
    DATA_DIR=/data
COPY --from=production-dependencies --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/build ./build
COPY --chown=node:node package.json server.js ./
COPY --chown=node:node drizzle ./drizzle
RUN mkdir -p /data && chown node:node /data
USER node
VOLUME /data
EXPOSE 3000
CMD ["node", "server.js"]
