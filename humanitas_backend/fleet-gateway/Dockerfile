FROM node:24-alpine AS builder

WORKDIR /app
COPY package.json tsconfig.json ./
RUN npm install
COPY src/ src/
RUN npm run build

FROM node:24-alpine
WORKDIR /app
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/package.json ./

ENV ERP_FORWARD_URL=http://host.docker.internal:3000/api/v1/fleet/gateway/http
ENV TELTONIKA_PORT=5027
ENV GT06_PORT=5023

EXPOSE 5027/tcp 5023/tcp

CMD ["node", "dist/server.js"]
