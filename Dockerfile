# Stage 1: Build static frontend bundle
FROM node:24-alpine AS builder
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY index.html build.mjs evolve-logo.png ./
COPY assets ./assets
COPY src ./src
RUN npm run build

# Stage 2: Production API + SQLite server
FROM node:24-alpine AS api
WORKDIR /app
ENV NODE_ENV=production
COPY package.json ./
COPY server ./server
COPY src/data ./src/data
COPY src/domain ./src/domain
COPY src/shared ./src/shared
RUN mkdir -p /data && chown -R node:node /data /app
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server/index.js"]

# Stage 3: Nginx static + reverse proxy
FROM nginx:1.27-alpine AS web
COPY deploy/nginx/security-headers.conf /etc/nginx/snippets/security-headers.conf
COPY deploy/nginx/default.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /app/dist /usr/share/nginx/html
EXPOSE 80
HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
  CMD wget -q -O - http://127.0.0.1/api/health > /dev/null || exit 1
