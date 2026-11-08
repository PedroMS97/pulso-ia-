# Testar o Pulso com WhatsApp de verdade pelo Twilio Sandbox

Para testar no seu celular enquanto a conta própria na Meta não está liberada. O Sandbox usa o
número de teste do Twilio (+1 415 523 8886) e só conversa com quem mandou o `join`. **Não serve
para as lojas piloto**: produção continua pela Meta direta (`WHATSAPP_MODO=real`).
Decisão: `docs/decisoes/012-twilio-sandbox.md`.

## 1. Entrar no sandbox (uma vez a cada 72 h)

Console do Twilio → **Messaging → Try it out → Send a WhatsApp message**. Mande do seu WhatsApp
`join <código>` para o número mostrado ali (use o QR code). Ele responde confirmando.

## 2. Subir o Pulso e o túnel

```sh
docker compose up -d
cloudflared tunnel --url http://localhost:8080
```

O `cloudflared` mostra uma URL `https://<nome>.trycloudflare.com`. Ela **muda a cada execução**:
se reiniciar o túnel, refaça os passos 3 e 4.

## 3. Preencher o `.env`

Só no `.env` (nunca no `.env.example`, que vai para o git):

```sh
WHATSAPP_MODO=twilio
TWILIO_ACCOUNT_SID=AC...          # Console > Account Info
TWILIO_AUTH_TOKEN=...             # Console > Account Info (segredo)
TWILIO_WHATSAPP_FROM=+14155238886
TUNEL_URL=https://<nome>.trycloudflare.com
TWILIO_WEBHOOK_URL=https://<nome>.trycloudflare.com/webhooks/twilio
TWILIO_STATUS_CALLBACK_URL=https://<nome>.trycloudflare.com/webhooks/twilio
ADMIN_CHAVE=<qualquer valor local>
SESSAO_SEGREDO=<qualquer valor local>
```

Depois: `docker compose up -d api worker` (recria os dois com o `.env` novo).

## 4. Apontar o sandbox para o Pulso

Console → **Messaging → Try it out → Send a WhatsApp message → Sandbox settings**:

- **When a message comes in:** `https://<nome>.trycloudflare.com/webhooks/twilio`, método **POST**
- **Status callback URL:** a mesma URL, **POST** (opcional)

Salve. A URL tem que ser **idêntica** à `TWILIO_WEBHOOK_URL`: a assinatura `X-Twilio-Signature`
é calculada sobre ela. Se não bater, a API responde 401 e loga `webhook do Twilio com assinatura
ausente ou inválida` junto com a URL que ela usou.

## 5. Cadastrar a loja com o seu número

```sh
curl -X POST http://localhost:8080/admin/lojas -H "content-type: application/json" \
  -H "x-admin-key: <ADMIN_CHAVE>" -d '{"nome":"Loja Teste","tipo":"servico",
  "metaMensalCentavos":1000000,"diasFechados":[0],
  "dono":{"nome":"Dono","telefone":"+55DDDNUMERO"},
  "profissionais":[{"nome":"Rafa","comissaoPct":40}]}'
```

Use o seu número em E.164, com o 9 (ex.: `+5511987650001`).

## 6. Conversar

Do seu WhatsApp, para o número do sandbox: `corte 45 pix`, `hoje`, `semana`, `meta`,
`desfazer`, `painel` (o link abre no celular pelo túnel).

## Limites do modo Twilio

- Só texto livre. Fechamento das 20h e alertas saem como texto com o corpo do template: chegam se
  você conversou com o sandbox nas últimas 24 h; fora disso o Twilio recusa (63016) e o worker
  registra a falha.
- O trial do Twilio tem crédito limitado e põe um aviso de conta de teste nas mensagens.
