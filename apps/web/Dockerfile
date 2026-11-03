# syntax=docker/dockerfile:1
# Imagem do painel. Contexto de build: raiz do monorepo.
#   docker build -f apps/web/Dockerfile --target dev .  (desenvolvimento, Vite com hot reload)
#   docker build -f apps/web/Dockerfile .               (produção: estáticos servidos por Caddy)

FROM node:22-bookworm-slim AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH CI=true
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/* \
  && corepack enable && corepack prepare pnpm@10.14.0 --activate
WORKDIR /app

FROM base AS dev
EXPOSE 5173
CMD ["pnpm", "--filter", "web", "dev", "--host", "0.0.0.0"]

FROM base AS build
# URL da API vista pelo navegador, embutida no bundle. Vazio = mesma origem (Caddy roteia).
ARG VITE_API_URL=""
ENV VITE_API_URL=$VITE_API_URL
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm fetch --frozen-lockfile
COPY . .
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm install --frozen-lockfile --offline
RUN pnpm --filter @pulso/shared build && pnpm --filter web build

FROM caddy:2-alpine AS prod
COPY --from=build /app/apps/web/dist /srv
# Servidor interno (HTTP); o HTTPS fica no Caddy de borda (Caddyfile da raiz).
RUN printf ':80 {\n\troot * /srv\n\tencode gzip zstd\n\ttry_files {path} /index.html\n\tfile_server\n}\n' > /etc/caddy/Caddyfile
EXPOSE 80
