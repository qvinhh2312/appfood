FROM node:24-slim AS build
WORKDIR /web
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
# Giá trị NEXT_PUBLIC_* được ghi cứng vào bản dựng: đổi thì phải dựng lại image.
# "/api": reverse proxy chuyển tiếp sang API trên cùng tên miền (deploy/Caddyfile).
ARG NEXT_PUBLIC_API_URL=/api
ARG NEXT_PUBLIC_MAP_STYLE=
ARG NEXT_PUBLIC_CONTACT=
ENV NEXT_OUTPUT=standalone NEXT_TELEMETRY_DISABLED=1
RUN npm run build

FROM node:24-slim
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
COPY --from=build /web/.next/standalone ./
COPY --from=build /web/.next/static ./.next/static
COPY --from=build /web/public ./public
USER node
CMD ["node", "server.js"]
