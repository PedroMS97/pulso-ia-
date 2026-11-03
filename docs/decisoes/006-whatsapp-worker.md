# 006 — Webhook do WhatsApp, worker, envios e jobs

**Status:** aceita · **Tarefa:** 06-whatsapp-worker · **Data:** 2026-11-03

## Contratos que mudaram

- **`@pulso/shared/fila`: ids de job sem `:`.** O BullMQ 6 recusa `jobId` com `:` (fora do
  formato legado de 3 partes), então `idJobMensagemRecebida('wamid.X')` = `msg:wamid.X`
  derrubava o enfileiramento. Agora: `msg.<wa_message_id>`, `fechamento.<lojaId>.<data>`,
  `alerta-movimento.<lojaId>.<data>`.
- **Novo subcaminho `@pulso/shared/servidor`** (só Node, usa `node:crypto`; fora do índice
  para não entrar no bundle do painel):
  - `gerarTokenPainel`, `hashTokenPainel`, `BYTES_TOKEN_PAINEL` — movidos de
    `apps/api/src/sessao` (que agora reexporta, sem mudar comportamento) para o worker gerar o
    link do comando `painel`; e `urlPainel(webUrl, token)`.
  - `mascararTelefone` (`+55 24 9****-2947`) e `variantesTelefone` (com e sem o 9º dígito).
- **`criarApp` (apps/api/src/app.ts)** ganhou `whatsappAppSecret`, `whatsappVerifyToken`,
  `redisUrl`, `dadosWebhook` e `filaMensagens`; `index.ts` passa as variáveis de ambiente.
- **Rotas novas:** `GET/POST /webhooks/whatsapp`; no simulador, `POST /dev/mensagem`
  (`{ telefone, texto, waMessageId? }` → 202) e `GET /dev/conversa?telefone=&limite=`.
- **Worker:** `processadores` virou `criarProcessadores(ctx)` (dependências injetadas).
- **Env do worker:** `WHATSAPP_GRAPH_VERSAO` (padrão `v23.0`) e `AGENDADOR_INTERVALO_MS`
  (padrão 60000). `WHATSAPP_MODO=real` exige `WHATSAPP_TOKEN` e `WHATSAPP_PHONE_NUMBER_ID`.
- **Dependências:** `ioredis` em api e worker (o BullMQ 6 o tem como peer opcional);
  `@anthropic-ai/sdk` no worker.

Schema do banco: sem mudança.

## Decisões

**Webhook (apps/api).** O corpo é lido cru (parser só dentro do plugin) e a assinatura
`X-Hub-Signature-256` é conferida com HMAC-SHA256 em tempo constante. Sem
`WHATSAPP_APP_SECRET` todo POST é rejeitado (401). Cada mensagem é gravada em `mensagens`
(`entrada`, `recebida`, `loja_id` nulo) antes do 200; `wa_message_id` repetido não grava de
novo e só reenfileira se ainda estiver `recebida`. Falha ao gravar/enfileirar → 500 e a Meta
reenvia. Payload assinado mas de outro `object` → 200 e ignorado. Status de entrega
(`sent/delivered/read/failed`) atualizam as mensagens de saída sem regredir.

**Idempotência no worker.** Mensagem que não está `recebida` é ignorada; a venda é única por
`vendas.mensagem_id` (um retry depois de gravar a venda só reenvia a resposta). `desfazer`
marca a mensagem como processada antes de responder, para um retry não desfazer outra venda.

**Identificação da loja.** Pelo telefone do remetente em `usuarios.telefone`, testando também
a forma com/sem o 9º dígito (a Meta entrega `wa_id` de contas antigas sem ele). A resposta vai
para o número que mandou. Número sem loja ou loja inativa recebe o texto `nao_cadastrado`.
Áudio, imagem etc. recebem a ajuda (mensagem `ignorada`).

**Hora da venda** = timestamp da mensagem na Meta (nunca no futuro), não a hora em que a fila
processou.

**Jobs agendados.** Um agendador no worker roda a cada minuto, lista as lojas ativas e
enfileira o que venceu hoje (fuso `America/Sao_Paulo`): fechamento a partir de
`hora_fechamento` até 23:59 (se o worker estava fora no horário, sai quando voltar);
alerta de movimento entre 15:00 e 15:59. Dia fechado não enfileira e o processador confere de
novo. Duplicados barrados em duas camadas: `jobId` determinístico e a reserva em
`alertas_enviados` (única por loja, tipo, referência) feita **antes** do envio; se o envio
falhar, a reserva é desfeita e o BullMQ tenta de novo (5 vezes, backoff exponencial).
Mais de um worker rodando é seguro.

**Alerta de movimento — histórico.** Uma semana só conta como histórico se a loja já tinha
venda antes das 15h daquele dia; com menos de 4 semanas, não alerta (`avaliarMovimento`).

**Meta atingida.** Depois de cada venda, se o total do mês (até o fim do dia) ≥ meta, reserva
`meta_atingida` com referência `AAAA-MM` e responde em seguida ao "Lançado". Uma vez por mês.

**Envio.** Cloud API oficial (`/<versão>/<phone-number-id>/messages`), retry exponencial com
jitter em 429, 5xx, códigos temporários da Meta e falha de rede, respeitando `Retry-After`.
Erro permanente vira `UnrecoverableError` (sem retry). Workers com `limiter` de 20 jobs/s.
Texto livre só na janela de 24 h; fora dela, templates `pulso_fechamento_diario` e
`pulso_alerta` (ver `docs/whatsapp-templates.md`). Toda saída é gravada em `mensagens`
(`saida`, `enviada`, com o `wa_message_id` devolvido pela Meta).

**Simulador** (`WHATSAPP_MODO=simulador`): o envio vira log (com o texto, que é o objetivo do
simulador) e linha em `mensagens`; `GET /dev/conversa` mostra a conversa.

**LLM.** Com `ANTHROPIC_API_KEY`, o worker injeta o fallback no parser usando o SDK oficial:
`PROMPT_SISTEMA_LLM` + `montarEntradaLlm`, `output_config.format` com JSON Schema
equivalente a `saidaLlmSchema`, `effort: low`, sem `temperature`. Recusa ou corte por
`max_tokens` → o parser cai para a ajuda. Sem chave, mensagens incertas viram ajuda.

**Logs.** Telefone sempre mascarado; conteúdo das mensagens fora dos logs (exceto o envio
simulado).

## Fica para depois

- Fechamento que perdeu o dia inteiro (worker fora das 20h à meia-noite) não é recuperado.
- Proativos vão para o telefone cadastrado do dono, não para a forma do `wa_id`.
- Sem limite de respostas para números não cadastrados.
