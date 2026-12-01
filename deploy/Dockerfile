FROM node:24-bookworm-slim AS dependencies
WORKDIR /app
COPY package*.json ./
RUN npm ci

FROM dependencies AS build
COPY tsconfig*.json ./
COPY frontend ./frontend
COPY backend ./backend
RUN npm run build && npm prune --omit=dev

FROM dependencies AS integration
COPY --chown=node:node tsconfig*.json ./
COPY --chown=node:node frontend ./frontend
COPY --chown=node:node backend ./backend
COPY --chown=node:node migrations ./migrations
COPY --chown=node:node scripts ./scripts
COPY --chown=node:node tests ./tests
RUN chown -R node:node /app
USER node
CMD ["node", "scripts/test-application.mjs", "--disposable"]

FROM node:24-bookworm-slim AS api
ARG RELEASE_REVISION=unversioned
LABEL org.opencontainers.image.revision=$RELEASE_REVISION
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist/server ./dist/server
COPY --chown=node:node package.json ./
COPY --chown=node:node migrations ./migrations
USER node
EXPOSE 3000
CMD ["node", "dist/server/start.js"]

FROM nginxinc/nginx-unprivileged:stable-alpine AS web
ARG RELEASE_REVISION=unversioned
LABEL org.opencontainers.image.revision=$RELEASE_REVISION
COPY --from=build /app/dist/client /usr/share/nginx/html
COPY deploy/nginx/default.conf /etc/nginx/templates/default.conf.template
COPY deploy/nginx/nginx.conf /etc/nginx/nginx.conf
COPY --chmod=755 deploy/nginx/05-create-template-dir.sh /docker-entrypoint.d/05-create-template-dir.sh
USER 101

# Same web image, but plain HTTP for a server whose own Nginx handles HTTPS.
FROM web AS web-proxied
COPY deploy/nginx/behind-proxy.conf /etc/nginx/templates/default.conf.template
