import type { FastifyPluginAsync } from 'fastify';
import type { DadosWebhook } from './dados.js';
import type { FilaMensagens } from './fila.js';
import { assinaturaValida, extrairEventos, webhookMetaSchema } from './meta.js';
import { receberMensagem } from './receber.js';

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
