# Tarefa 01 — Fundação do monorepo e contratos

- **Agente:** `arquiteto` (use `.claude/agents/arquiteto.md`)
- **Depende de:** —
- **Worktree:** nova, a partir do `master` atualizado

## Objetivo

Montar a base para que todos os outros agentes trabalhem em paralelo sem conflito.

Leia antes: `CLAUDE.md` e `docs/mvp-spec.md`.

## Arquivos que você pode mexer

- `package.json`, `pnpm-workspace.yaml`, `tsconfig.base.json`, ESLint, Prettier, Vitest
- `apps/api`, `apps/worker`, `apps/web`, `packages/shared` (esqueletos que compilam)
- `apps/api/prisma/schema.prisma` + primeira migração
- `packages/shared/src/{tipos,contratos,fila}.ts` e stubs de `parser/` e `calculos/`
- `docker-compose.yml` mínimo (db e redis) e `.env.example` inicial
- `docs/decisoes/001-stack.md`

## Critérios de aceite

- [ ] `pnpm install && pnpm -r build && pnpm -r test` passa do zero
- [ ] Schema com todas as tabelas da seção 4, índices e unicidades
- [ ] Contratos zod de todas as rotas `/painel/*` exportados de `packages/shared`
- [ ] Stubs de `parsear`, `formatarMensagem` e das funções de cálculo com assinaturas finais
- [ ] Formato dos jobs da fila (`mensagem-recebida`, `fechamento-diario`, `alerta-movimento`) tipado
- [ ] `pnpm -r build` e `pnpm -r test` passando

## Ao terminar

Faça commit na sua branch com mensagem clara e envie o `worker_done` com um resumo de três partes: o que foi feito, o que ficou de fora e qualquer contrato que mudou.
