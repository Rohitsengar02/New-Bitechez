# BiteChez: one image that serves the website, POS, guest QR pages, admin panel and the API.

# ---- 1. Build the web app (landing, POS, QR, admin)
FROM node:22-alpine AS web
WORKDIR /app
ENV ELECTRON_SKIP_BINARY_DOWNLOAD=1 SKIP_NATIVE_REBUILD=1
COPY package.json package-lock.json ./
COPY scripts ./scripts
RUN npm ci --no-audit --no-fund
COPY tsconfig.json vite.web.config.ts ./
COPY src ./src
# Same-origin API: the browser calls /api on the domain it was loaded from.
ENV VITE_API_URL=
RUN npm run web:build

# ---- 1b. Build BiteChez Field for the web (served at field.<domain>, same-origin /api)
FROM node:22-alpine AS field
WORKDIR /field
COPY field/package.json field/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY field/ ./
ENV VITE_API_URL=/
RUN npm run build

# ---- 2. Build the API server
FROM node:22-alpine AS api
WORKDIR /srv
COPY server/package.json server/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY server/tsconfig.json ./
COPY server/scripts ./scripts
COPY server/src ./src
RUN npm run build && npm prune --omit=dev

# ---- 3. Runtime
FROM node:22-alpine
WORKDIR /srv
ENV NODE_ENV=production PORT=8080 WEB_DIR=/srv/web FIELD_WEB_DIR=/srv/field-web
COPY --from=api /srv/node_modules ./node_modules
COPY --from=api /srv/dist ./dist
COPY --from=api /srv/package.json ./package.json
COPY --from=web /app/out/web ./web
COPY --from=field /field/dist ./field-web
USER node
EXPOSE 8080
# busybox wget ships with the alpine image.
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 CMD wget -qO- http://127.0.0.1:8080/api/health || exit 1
CMD ["node", "dist/index.js"]
