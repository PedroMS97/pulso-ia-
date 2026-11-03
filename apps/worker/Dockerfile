# syntax=docker/dockerfile:1
# Imagem do worker. Contexto de build: raiz do monorepo.
#   docker build -f apps/worker/Dockerfile --target dev .  (desenvolvimento)
#   docker build -f apps/worker/Dockerfile .               (produção, padrão)

FROM node:22-bookworm-slim AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH CI=true
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/* \
  && corepack enable && corepack prepare pnpm@10.14.0 --activate
WORKDIR /app

FROM base AS dev
CMD ["pnpm", "--filter", "worker", "dev"]

FROM base AS build
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm fetch --frozen-lockfile
COPY . .
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm install --frozen-lockfile --offline
RUN pnpm --filter @pulso/shared build && pnpm --filter worker build
# O schema Prisma mora em apps/api; o worker usa o mesmo client.
# Depois do generate, o CLI do Prisma, TypeScript e fontes saem (não são usados em runtime).
RUN pnpm --filter worker deploy --prod --legacy /out \
  && mkdir -p /out/prisma && cp apps/api/prisma/schema.prisma /out/prisma/ \
  && cd /out && /app/node_modules/.bin/prisma generate --schema prisma/schema.prisma \
  && rm -rf node_modules/.pnpm/prisma@* node_modules/.pnpm/@prisma+engines@* \
    node_modules/.pnpm/typescript@* node_modules/.pnpm/effect@* \
    src tsconfig*.json vitest.config.ts Dockerfile

FROM node:22-bookworm-slim AS prod
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build --chown=node:node /out ./
USER node
CMD ["node", "dist/index.js"]
