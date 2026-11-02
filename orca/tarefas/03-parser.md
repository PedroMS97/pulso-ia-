# Tarefa 03 — Parser de mensagens e textos das respostas

- **Agente:** `ia-mensagens` (use `.claude/agents/ia-mensagens.md`)
- **Depende de:** 01
- **Worktree:** nova, a partir do `master` atualizado

## Objetivo

Implementar `parsear` e `formatarMensagem` em `packages/shared`.

Leia antes: `CLAUDE.md` e `docs/mvp-spec.md`.

## Arquivos que você pode mexer

- `packages/shared/src/parser/**`, `packages/shared/src/mensagens/**`
- testes correspondentes

## Critérios de aceite

- [ ] Todos os exemplos da tabela da seção 5 passam
- [ ] +20 casos próprios, cobertura do parser > 90%
- [ ] Fallback LLM injetável, com JSON validado e timeout de 5 s
- [ ] Textos da seção 6 com "vendas"/"atendimentos" conforme o tipo da loja
- [ ] `pnpm -r build` e `pnpm -r test` passando

## Ao terminar

Faça commit na sua branch com mensagem clara e envie o `worker_done` com um resumo de três partes: o que foi feito, o que ficou de fora e qualquer contrato que mudou.
