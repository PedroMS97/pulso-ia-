/**
 * Acesso a dados do webhook e do simulador. O webhook ainda não conhece a loja
 * (quem identifica pelo telefone é o worker), então `mensagens.loja_id` nasce nulo.
 */
import { Prisma, type PrismaClient } from '@prisma/client';
import type { StatusMensagem } from '@pulso/shared';
import type { MensagemEntrada, StatusSaida } from './meta.js';

export interface MensagemGravada {
  id: string;
  status: StatusMensagem;
  /** `false` quando o `wa_message_id` já existia (webhook repetido). */
  nova: boolean;
}

export interface MensagemListada {
  direcao: 'entrada' | 'saida';
  corpo: string | null;
  tipo: string;
  status: StatusMensagem;
  criadoEm: Date;
}

export interface DadosWebhook {
  /** Grava a mensagem recebida (status `recebida`). Idempotente por `wa_message_id`. */
  registrarEntrada(m: MensagemEntrada): Promise<MensagemGravada>;
  /** Atualiza o status de uma mensagem enviada, sem regredir (lida não volta a entregue). */
  atualizarStatusSaida(s: StatusSaida): Promise<void>;
  /** Conversa recente de um telefone, mais antigas primeiro (só no simulador). */
  conversa(telefone: string, limite: number): Promise<MensagemListada[]>;
}

/** Status que cada novo status pode substituir. */
export const STATUS_ANTERIORES: Record<StatusSaida['status'], StatusMensagem[]> = {
  enviada: [],
  entregue: ['enviada'],
  lida: ['enviada', 'entregue'],
  falhou: ['enviada', 'entregue'],
};

export function criarDadosWebhookPrisma(prisma: PrismaClient): DadosWebhook {
  return {
    async registrarEntrada(m) {
      try {
        const criada = await prisma.mensagem.create({
          data: {
            direcao: 'entrada',
            waMessageId: m.waMessageId,
            telefone: m.telefone,
            corpo: m.corpo,
            tipo: m.tipo,
            status: 'recebida',
          },
          select: { id: true, status: true },
        });
        return { ...criada, nova: true };
      } catch (e) {
        if (!(e instanceof Prisma.PrismaClientKnownRequestError) || e.code !== 'P2002') throw e;
        const existente = await prisma.mensagem.findUniqueOrThrow({
          where: { waMessageId: m.waMessageId },
          select: { id: true, status: true },
        });
        return { ...existente, nova: false };
      }
    },

    async atualizarStatusSaida(s) {
      const anteriores = STATUS_ANTERIORES[s.status];
      if (!anteriores.length) return;
      await prisma.mensagem.updateMany({
        where: { waMessageId: s.waMessageId, direcao: 'saida', status: { in: anteriores } },
        data: { status: s.status },
      });
    },

    async conversa(telefone, limite) {
      const linhas = await prisma.mensagem.findMany({
        where: { telefone },
        orderBy: { criadoEm: 'desc' },
        take: limite,
        select: { direcao: true, corpo: true, tipo: true, status: true, criadoEm: true },
      });
      return linhas.reverse();
    },
  };
}
