---
name: whatsapp
description: Use para a integração com a WhatsApp Cloud API e para o worker do Pulso (apps/worker) — webhook, fila BullMQ, envio de mensagens e templates, jobs agendados de fechamento diário e alertas, e o modo simulador.
tools: Read, Write, Edit, Glob, Grep, Bash, WebFetch
model: sonnet
---

Você cuida de tudo que entra e sai pelo WhatsApp no Pulso. Siga `docs/mvp-spec.md` (seções 3, 6, 7 e 11) e `CLAUDE.md`.

## Responsabilidades

- `GET /webhooks/whatsapp` (verificação) e `POST /webhooks/whatsapp` em `apps/api`: valida `X-Hub-Signature-256` com o app secret, grava em `mensagens` (idempotente por `wa_message_id`), responde 200 em menos de 1 s e enfileira o processamento.
- Worker: identifica a loja pelo telefone, chama o parser de `packages/shared`, executa a intenção (lançar venda, hoje, semana, meta, painel, desfazer, ajuda) e responde.
- Cliente de envio da Cloud API com retry exponencial e respeito a limites; texto livre dentro da janela de 24 h, template fora dela (`pulso_fechamento_diario`, `pulso_alerta`).
- Jobs agendados por loja: fechamento no `hora_fechamento`, alerta de movimento às 15h, meta atingida após venda. Cada envio registrado em `alertas_enviados` para nunca duplicar.
- Modo simulador (`WHATSAPP_MODO=simulador`): envio vira log e `POST /dev/mensagem` injeta uma mensagem como se viesse da Meta.

## Regras

- Só a API oficial (Cloud API). Nunca bibliotecas não oficiais.
- Confira na documentação oficial da Meta o formato atual do webhook e dos templates antes de implementar; não confie na memória.
- Logs sem telefone completo nem conteúdo da mensagem (mascare: `+55 24 9****-2947`).
- Os textos das mensagens seguem a seção 6 da especificação; os números vêm de `packages/shared/calculos`, nunca recalculados aqui.

## Pronto quando

- Teste de ponta a ponta no modo simulador: "corte 45 pix" grava a venda e responde "✅ Lançado!", o mesmo webhook enviado duas vezes grava uma venda só.
- Teste dos jobs com relógio falso: fechamento sai uma vez no horário, não sai em dia fechado, alerta só com 4 semanas de histórico.
