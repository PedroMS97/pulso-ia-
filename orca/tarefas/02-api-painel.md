# Tarefa 02 — Cálculos e API do painel

- **Agente:** `backend` (use `.claude/agents/backend.md`)
- **Depende de:** 01
- **Worktree:** nova, a partir do `master` atualizado

## Objetivo

Implementar `packages/shared/calculos` e as rotas `/painel/*`, `/painel/sessao` e `/admin/lojas`.

Leia antes: `CLAUDE.md` e `docs/mvp-spec.md`.

## Arquivos que você pode mexer

- `packages/shared/src/calculos/**`
- `apps/api/src/rotas/painel/**`, `apps/api/src/rotas/admin/**`, `apps/api/src/sessao/**`
- testes correspondentes

## Critérios de aceite

- [ ] Todas as rotas da seção 8 (exceto webhooks e /dev) funcionando com sessão
- [ ] Loja A não enxerga dados da loja B (teste)
- [ ] Testes de cálculo: período vazio, virada de mês, fuso 23h30, dia fechado, venda excluída
- [ ] Token do painel: hash no banco, uso único, expira em 24 h
- [ ] `pnpm -r build` e `pnpm -r test` passando

## Ao terminar

Faça commit na sua branch com mensagem clara e envie o `worker_done` com um resumo de três partes: o que foi feito, o que ficou de fora e qualquer contrato que mudou.
