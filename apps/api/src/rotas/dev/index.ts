import { randomUUID } from 'node:crypto';
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { telefoneE164Schema } from '@pulso/shared';
import type { DadosWebhook } from '../webhooks/dados.js';
import type { FilaMensagens } from '../webhooks/fila.js';
import { receberMensagem } from '../webhooks/receber.js';

export interface OpcoesDev {
  dados: DadosWebhook;
  fila: FilaMensagens;
  agora: () => Date;
}

const mensagemDevSchema = z.object({
  telefone: telefoneE164Schema,
  texto: z.string().min(1).max(4096),
  /** Opcional: repetir um id simula o webhook reenviado pela Meta. */
  waMessageId: z.string().min(1).max(200).optional(),
});

const conversaQuerySchema = z.object({
  telefone: telefoneE164Schema,
  limite: z.coerce.number().int().min(1).max(100).default(20),
});

/**
 * Rotas do simulador (só com WHATSAPP_MODO=simulador; ver app.ts).
 * - POST /dev/mensagem `{ telefone, texto }` injeta uma mensagem como se viesse da Meta.
 * - GET /dev/conversa?telefone= mostra a conversa (entradas e respostas do worker).
 */
export const rotasDev: FastifyPluginAsync<OpcoesDev> = async (app, opcoes) => {
  app.post('/mensagem', async (req, reply) => {
    const corpo = mensagemDevSchema.safeParse(req.body);
    if (!corpo.success) {
      return reply.code(400).send({
        erro: 'requisicao_invalida',
        mensagem: 'Envie { "telefone": "+55…", "texto": "corte 45 pix" }.',
      });
    }
    const waMessageId = corpo.data.waMessageId ?? `sim.${randomUUID()}`;
    const r = await receberMensagem(
      {
        waMessageId,
        telefone: corpo.data.telefone,
        tipo: 'text',
        corpo: corpo.data.texto,
        recebidaEm: opcoes.agora(),
      },
      { dados: opcoes.dados, fila: opcoes.fila, log: req.log },
    );
    return reply.code(202).send({ waMessageId, ...r });
  });

  app.get('/conversa', async (req, reply) => {
    const q = conversaQuerySchema.safeParse(req.query);
    if (!q.success) {
      return reply
        .code(400)
        .send({ erro: 'requisicao_invalida', mensagem: 'Informe ?telefone=+55… (E.164).' });
    }
    const mensagens = await opcoes.dados.conversa(q.data.telefone, q.data.limite);
    return {
      mensagens: mensagens.map((m) => ({ ...m, criadoEm: m.criadoEm.toISOString() })),
    };
  });
};
