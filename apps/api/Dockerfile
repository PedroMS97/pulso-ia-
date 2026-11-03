# syntax=docker/dockerfile:1
# Imagem da API. Contexto de build: raiz do monorepo.
#   docker build -f apps/api/Dockerfile --target dev .      (desenvolvimento, usado pelo docker-compose.yml)
#   docker build -f apps/api/Dockerfile --target migrate .  (roda prisma migrate deploy)
#   docker build -f apps/api/Dockerfile .                   (produção, padrão)

FROM node:22-bookworm-slim AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH CI=true
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/* \
  && corepack enable && corepack prepare pnpm@10.14.0 --activate
WORKDIR /app

# Desenvolvimento: o código vem por bind mount; dependências ficam em volumes.
FROM base AS dev
CMD ["pnpm", "--filter", "api", "dev"]

# Build: instala tudo (inclui prisma CLI) e compila shared + api.
FROM base AS build
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm fetch --frozen-lockfile
COPY . .
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm install --frozen-lockfile --offline
RUN pnpm --filter @pulso/shared build && pnpm --filter api build
# Pacote isolado só com dependências de produção + client Prisma gerado.
# Depois do generate, o CLI do Prisma, TypeScript e fontes saem (não são usados em runtime).
RUN pnpm --filter api deploy --prod --legacy /out \
  && cd /out && /app/node_modules/.bin/prisma generate --schema prisma/schema.prisma \
  && rm -rf node_modules/.pnpm/prisma@* node_modules/.pnpm/@prisma+engines@* \
    node_modules/.pnpm/typescript@* node_modules/.pnpm/effect@* \
    src tsconfig*.json vitest.config.ts Dockerfile

# Migrações: precisa do prisma CLI (devDependency), por isso parte do build.
FROM build AS migrate
WORKDIR /app/apps/api
CMD ["pnpm", "prisma", "migrate", "deploy"]

FROM node:22-bookworm-slim AS prod
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build --chown=node:node /out ./
USER node
EXPOSE 3000
CMD ["node", "dist/index.js"]
