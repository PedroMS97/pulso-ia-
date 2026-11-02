# Tarefa 07 — Revisão geral e teste de ponta a ponta

- **Agente:** `qa` (use `.claude/agents/qa.md`)
- **Depende de:** 02, 03, 04, 05, 06
- **Worktree:** nova, a partir do `master` atualizado

## Objetivo

Revisar o `master` inteiro com a checklist do agente `qa` e rodar o fluxo completo no simulador: cadastrar loja → lançar 5 vendas → pedir hoje/semana/meta → pedir painel → abrir o link → conferir os números do painel com as mensagens.

Leia antes: `CLAUDE.md` e `docs/mvp-spec.md`.

## Arquivos que você pode mexer

- apenas `**/*.test.ts` e `docs/revisao-mvp.md`

## Critérios de aceite

- [ ] `docs/revisao-mvp.md` com itens classificados (bloqueia / deveria / sugestão)
- [ ] Teste de ponta a ponta automatizado do fluxo acima
- [ ] Números do painel batem com os das mensagens
- [ ] `pnpm -r build` e `pnpm -r test` passando

## Ao terminar

Faça commit na sua branch com mensagem clara e envie o `worker_done` com um resumo de três partes: o que foi feito, o que ficou de fora e qualquer contrato que mudou.
