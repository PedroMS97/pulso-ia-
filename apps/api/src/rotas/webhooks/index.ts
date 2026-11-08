import type { FastifyPluginAsync } from 'fastify';
import type { DadosWebhook } from './dados.js';
import type { FilaMensagens } from './fila.js';
import { assinaturaValida, extrairEventos, webhookMetaSchema } from './meta.js';
import { receberMensagem } from './receber.js';
import { assinaturaTwilioValida, extrairEventoTwilio, lerFormulario } from './twilio.js';

export interface OpcoesWebhooks {
  dados: DadosWebhook;
  fila: FilaMensagens;
  /** WHATSAPP_APP_SECRET. Vazio: todo POST é rejeitado. */
  appSecret: string;
  /** WHATSAPP_VERIFY_TOKEN. Vazio: a verificação (GET) é recusada. */
  verifyToken: string;
  agora: () => Date;
}

/**
 * GET/POST /webhooks/whatsapp — WhatsApp Cloud API.
 * O POST valida `X-Hub-Signature-256` sobre o corpo cru, grava, enfileira e responde 200.
 * Erro ao gravar/enfileirar → 500 e a Meta reenvia (a gravação é idempotente).
 */
export const rotasWebhooks: FastifyPluginAsync<OpcoesWebhooks> = async (app, opcoes) => {
  // Corpo cru para conferir a assinatura. Vale só dentro deste plugin (encapsulado).
  app.addContentTypeParser('application/json', { parseAs: 'buffer' }, (_req, corpo, feito) => {
    feito(null, corpo);
  });

  if (!opcoes.appSecret) {
    app.log.warn('WHATSAPP_APP_SECRET vazio: POST /webhooks/whatsapp vai rejeitar tudo');
  }

  app.get('/whatsapp', async (req, reply) => {
    const q = req.query as Record<string, string | undefined>;
    if (
      q['hub.mode'] === 'subscribe' &&
      opcoes.verifyToken &&
      q['hub.verify_token'] === opcoes.verifyToken &&
      q['hub.challenge']
    ) {
      return reply.type('text/plain').send(q['hub.challenge']);
    }
    return reply.code(403).send({ erro: 'verificacao_recusada', mensagem: 'Token inválido.' });
  });

  app.post('/whatsapp', async (req, reply) => {
    const corpo = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    const cabecalho = req.headers['x-hub-signature-256'];
    if (
      !assinaturaValida(
        corpo,
        typeof cabecalho === 'string' ? cabecalho : undefined,
        opcoes.appSecret,
      )
    ) {
      req.log.warn('webhook com assinatura ausente ou inválida');
      return reply
        .code(401)
        .send({ erro: 'assinatura_invalida', mensagem: 'Assinatura inválida.' });
    }

    let json: unknown;
    try {
      json = JSON.parse(corpo.toString('utf8'));
    } catch {
      return reply.code(400).send({ erro: 'requisicao_invalida', mensagem: 'JSON inválido.' });
    }
    const payload = webhookMetaSchema.safeParse(json);
    // Assinado, mas fora do formato esperado: confirma para a Meta não reenviar.
    if (!payload.success || payload.data.object !== 'whatsapp_business_account') {
      return reply.code(200).send({ ok: true });
    }

    const { mensagens, status } = extrairEventos(payload.data, opcoes.agora());
    for (const m of mensagens) {
      await receberMensagem(m, { dados: opcoes.dados, fila: opcoes.fila, log: req.log });
    }
    for (const s of status) await opcoes.dados.atualizarStatusSaida(s);
    return reply.code(200).send({ ok: true });
  });
};

export interface OpcoesWebhookTwilio {
  dados: DadosWebhook;
  fila: FilaMensagens;
  /** TWILIO_AUTH_TOKEN. Vazio: todo POST é rejeitado. */
  authToken: string;
  /**
   * URL pública exata configurada no Twilio (TWILIO_WEBHOOK_URL). A assinatura é calculada
   * sobre ela; atrás de túnel + proxy o protocolo e o host vistos pela API podem diferir.
   * Vazia: reconstrói a partir de `x-forwarded-proto`/`host`.
   */
  urlPublica: string;
  agora: () => Date;
}

/** TwiML vazio: confirma sem o Twilio responder nada sozinho (quem responde é o worker). */
const TWIML_VAZIO = '<?xml version="1.0" encoding="UTF-8"?><Response></Response>';

/**
 * POST /webhooks/twilio — mensagens recebidas e status de entrega do WhatsApp pelo Twilio.
 * Mesmo caminho da Meta depois de validar: grava (idempotente por MessageSid), enfileira e
 * responde 200.
 */
export const rotasWebhookTwilio: FastifyPluginAsync<OpcoesWebhookTwilio> = async (app, opcoes) => {
  app.addContentTypeParser(
    'application/x-www-form-urlencoded',
    { parseAs: 'string' },
    (_req, corpo, feito) => {
      feito(null, corpo);
    },
  );

  if (!opcoes.authToken) {
    app.log.warn('TWILIO_AUTH_TOKEN vazio: POST /webhooks/twilio vai rejeitar tudo');
  }

  app.post('/twilio', async (req, reply) => {
    const params = lerFormulario(typeof req.body === 'string' ? req.body : '');
    const proto = String(req.headers['x-forwarded-proto'] ?? req.protocol).split(',')[0];
    const url = opcoes.urlPublica || `${proto}://${req.headers.host ?? ''}${req.url}`;
    const cabecalho = req.headers['x-twilio-signature'];
    if (
      !assinaturaTwilioValida(
        url,
        params,
        typeof cabecalho === 'string' ? cabecalho : undefined,
        opcoes.authToken,
      )
    ) {
      // A URL não é segredo e é a causa mais comum (TWILIO_WEBHOOK_URL diferente do console).
      req.log.warn({ url }, 'webhook do Twilio com assinatura ausente ou inválida');
      return reply
        .code(401)
        .send({ erro: 'assinatura_invalida', mensagem: 'Assinatura inválida.' });
    }

    const { mensagem, status } = extrairEventoTwilio(params, opcoes.agora());
    if (mensagem) {
      await receberMensagem(mensagem, { dados: opcoes.dados, fila: opcoes.fila, log: req.log });
    }
    if (status) await opcoes.dados.atualizarStatusSaida(status);
    return reply.code(200).type('text/xml').send(TWIML_VAZIO);
  });
};
