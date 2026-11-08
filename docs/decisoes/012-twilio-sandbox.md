# 012 — Modo Twilio para testes com WhatsApp real

- **Data:** 2026-11-08
- **Quem decidiu:** coordenador, a pedido do Pedro ("e se eu substituir pelo twillo para testar")

## Contexto

A conta WhatsApp Business própria na Meta está restrita (erro 130497, mensagens pagas
bloqueadas) até haver forma de pagamento e verificação da empresa, que exige CNPJ. O Pedro
ainda não tem empresa aberta e quer testar o Pulso no próprio celular.

## Decisão

Novo valor `WHATSAPP_MODO=twilio`, ao lado de `real` (Meta) e `simulador`:

- **Worker:** `criarEnviadorTwilio` (`apps/worker/src/whatsapp/twilio.ts`) implementa a mesma
  interface `Enviador`. Envia por `POST /2010-04-01/Accounts/<sid>/Messages.json` com Basic auth.
  Template vira texto (`renderizarTemplate`). O código 63016 (janela fechada) é traduzido para o
  código da Meta que o mensageiro já entende. O retry com backoff foi extraído para
  `repetirEnvio` e é usado pelos dois provedores.
- **API:** `POST /webhooks/twilio` (`apps/api/src/rotas/webhooks/twilio.ts`), formulário
  `x-www-form-urlencoded`. Valida `X-Twilio-Signature` (HMAC-SHA1 sobre a URL pública +
  parâmetros ordenados), testada com o exemplo da documentação do Twilio. Mensagens recebidas
  seguem o mesmo caminho da Meta (`receberMensagem`: grava idempotente por `MessageSid`,
  enfileira). Status (`sent`, `delivered`, `read`, `failed`/`undelivered`) atualizam a saída.
- **Config:** `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_WHATSAPP_FROM`,
  `TWILIO_WEBHOOK_URL`, `TWILIO_STATUS_CALLBACK_URL`. No compose, `TUNEL_URL` vira o `WEB_URL`
  para o link do painel abrir no celular.

Contratos: nenhuma mudança no banco nem em `packages/shared`. Rota nova `POST /webhooks/twilio`
e novo valor no enum `WHATSAPP_MODO` (api e worker).

## Por que não trocar a Meta pelo Twilio de vez

O Twilio é parceiro oficial da Meta (respeita "nada de API não oficial"), mas cobra uma taxa por
mensagem além do preço da Meta, e um número próprio nele também exige conta Meta Business
verificada. Para o piloto continua valendo a Meta direta; o Twilio fica para testes.

Guia: `docs/twilio-sandbox.md`.
