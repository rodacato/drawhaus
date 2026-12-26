# Use slim (glibc) for builder — Alpine/musl breaks npm optional deps
# for native bindings (rollup, lightningcss) even with npm install
FROM node:26.15.0-slim AS builder
WORKDIR /app

# Copy all package manifests for workspace resolution
COPY package.json package-lock.json ./
COPY apps/backend/package.json apps/backend/
COPY apps/frontend/package.json apps/frontend/
COPY packages/helpers/package.json packages/helpers/
COPY packages/board-image/package.json packages/board-image/
COPY packages/mermaid-to-excalidraw/package.json packages/mermaid-to-excalidraw/
COPY packages/plantuml-to-excalidraw/package.json packages/plantuml-to-excalidraw/
COPY e2e/package.json e2e/

RUN npm ci

# Copy source for backend and its workspace dependencies
# Package tsconfigs extend this base; without it tsc fails with TS5083
COPY packages/tsconfig.base.json packages/
COPY packages/helpers/ packages/helpers/
COPY packages/board-image/ packages/board-image/
COPY packages/mermaid-to-excalidraw/ packages/mermaid-to-excalidraw/
COPY apps/backend/ apps/backend/

# Build in order of dependency: the packages, then backend
RUN npm run build --workspace=@drawhaus/helpers \
 && npm run build --workspace=@drawhaus/mermaid-to-excalidraw \
 && npm run build --workspace=@drawhaus/board-image \
 && npm run build --workspace=backend

# ── Production ──
# Alpine 3.25 dropped postgresql16-client, and pg_dump must match the production server's major
FROM node:26.15.1-alpine3.24 AS production
# The fonts are for board images: Excalidraw's own have no emoji, and no symbols such as an arrow
RUN apk add --no-cache postgresql16-client font-dejavu font-noto-emoji
WORKDIR /app

ARG GIT_COMMIT=unknown
ENV NODE_ENV=production
ENV GIT_COMMIT=$GIT_COMMIT

# Copy workspace manifests for production install
COPY package.json package-lock.json ./
COPY apps/backend/package.json apps/backend/
COPY apps/frontend/package.json apps/frontend/
COPY packages/helpers/package.json packages/helpers/
COPY packages/board-image/package.json packages/board-image/
COPY packages/mermaid-to-excalidraw/package.json packages/mermaid-to-excalidraw/
COPY packages/plantuml-to-excalidraw/package.json packages/plantuml-to-excalidraw/
COPY e2e/package.json e2e/

RUN npm ci --omit=dev

# Copy built artifacts
COPY --from=builder /app/apps/backend/dist apps/backend/dist
COPY --from=builder /app/apps/backend/src/migrations apps/backend/dist/migrations
COPY --from=builder /app/packages/helpers/dist packages/helpers/dist
COPY --from=builder /app/packages/board-image/dist packages/board-image/dist
COPY --from=builder /app/packages/mermaid-to-excalidraw/dist packages/mermaid-to-excalidraw/dist

# A fresh named volume copies this ownership; one created by an older root image needs a chown first.
RUN mkdir -p /data/files /data/backups && chown -R node:node /data

WORKDIR /app/apps/backend
USER node
EXPOSE 4000
CMD ["node", "dist/main.js"]
