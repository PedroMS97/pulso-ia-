# Tarefa 05 — Painel mobile

- **Agente:** `frontend` (use `.claude/agents/frontend.md`)
- **Depende de:** 01
- **Worktree:** nova, a partir do `master` atualizado

## Objetivo

Construir `apps/web` consumindo os contratos de `packages/shared`. Enquanto a 02 não estiver no `master`, use um mock (MSW) com os mesmos contratos.

Leia antes: `CLAUDE.md` e `docs/mvp-spec.md`.

## Arquivos que você pode mexer

- `apps/web/**`

## Critérios de aceite

- [ ] Rota `/p/:token` e tela de link expirado
- [ ] Todos os blocos da seção 9, com estados carregando, vazio e erro
- [ ] Exclusão de lançamento com confirmação na própria tela
- [ ] Lighthouse mobile ≥ 90 (performance e acessibilidade)
- [ ] `pnpm -r build` e `pnpm -r test` passando

## Ao terminar

Faça commit na sua branch com mensagem clara e envie o `worker_done` com um resumo de três partes: o que foi feito, o que ficou de fora e qualquer contrato que mudou.
