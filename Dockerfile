# Bản đóng gói 1 container: build web React rồi chạy API Node phục vụ luôn web
FROM node:22-alpine AS web
WORKDIR /app/web
COPY web/package*.json ./
RUN npm ci
COPY web/ ./
RUN npm run build

FROM node:22-alpine
RUN apk add --no-cache font-dejavu
WORKDIR /app/server
COPY server/package*.json ./
RUN npm ci --omit=dev
COPY server/src ./src
COPY server/seed-assets ./seed-assets
COPY --from=web /app/web/dist /app/web/dist
ENV NODE_ENV=production WEB_DIR=/app/web/dist PDF_FONT=/usr/share/fonts/dejavu/DejaVuSans.ttf
EXPOSE 4000
HEALTHCHECK CMD wget -qO- http://localhost:4000/api/health || exit 1
CMD ["node", "src/index.js"]
