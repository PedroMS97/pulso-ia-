# Tarefa 06 — Webhook, worker, envios e jobs

- **Agente:** `whatsapp` (use `.claude/agents/whatsapp.md`)
- **Depende de:** 02, 03
- **Worktree:** nova, a partir do `master` atualizado

## Objetivo

Ligar o WhatsApp ao resto: webhook, fila, execução das intenções, envio e jobs agendados, com modo simulador.

Leia antes: `CLAUDE.md` e `docs/mvp-spec.md`.

## Arquivos que você pode mexer

- `apps/api/src/rotas/webhooks/**`, `apps/api/src/rotas/dev/**`
- `apps/worker/**`

## Critérios de aceite

- [ ] Assinatura `X-Hub-Signature-256` validada; webhook repetido não duplica venda
- [ ] No simulador: "corte 45 pix" grava a venda e responde "✅ Lançado!"
- [ ] Comandos hoje, semana, meta, painel (com link válido), desfazer e ajuda
- [ ] Fechamento diário, alerta de movimento e meta atingida, sem duplicar (relógio falso nos testes)
- [ ] Templates fora da janela de 24 h documentados em `docs/whatsapp-templates.md`
- [ ] `pnpm -r build` e `pnpm -r test` passando

## Ao terminar

Faça commit na sua branch com mensagem clara e envie o `worker_done` com um resumo de três partes: o que foi feito, o que ficou de fora e qualquer contrato que mudou.
