# syntax=docker/dockerfile:1
FROM node:26-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY web/package.json web/
COPY server/package.json server/
RUN npm ci
COPY web web
COPY server server
RUN npm run build

FROM node:26-alpine
WORKDIR /app
ENV NODE_ENV=production PORT=1443 SQLITE_PATH=/data/backyard.sqlite
COPY package.json package-lock.json ./
COPY web/package.json web/
COPY server/package.json server/
RUN npm ci --omit=dev --workspace server --include-workspace-root=false
COPY --from=build /app/web/dist web/dist
COPY --from=build /app/server/dist server/dist
COPY server/db server/db
COPY coureurs-import.xlsx ./coureurs-import.xlsx
RUN mkdir -p /data && chown node:node /data
USER node
VOLUME /data
EXPOSE 1443
WORKDIR /app/server
CMD ["node", "dist/index.js"]
